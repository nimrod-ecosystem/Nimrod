// modules/didyouknow.js — DID YOU KNOW: a fact, a quote or a word, one card at a time (row 2.223, notes FE 5 and FH).
//
// Mike, 2026-11-06: research saved once, used everywhere; chat's packs are facts (15 topics), quotes (12 groups) and words
// (6 levels), every fact and quote checked against a source. This is the FRONT END FE 5's answer described: one module that
// shows any mix, with "Show only these" (facts / quotes / words). Facts, Quotes and Words are the same module listed again
// with that row set (library.js RESEARCH_PRESETS), as Text is a Button: one module to fix, three names to find it by.
// (Argued against three registered types: each would need its own catalog entry, verbs and suite for a difference of one
// setting, and a saved screen keyed on a type could never be switched between them.)
//
// WHAT IT READS: research_index.js, the one index, never a pack itself; so what may be shown is decided there (flagged never;
// facts and quotes only when checked, unless "Only checked ones" is off; words unless flagged). The packs are the site's
// `research/` folder (`research/index.json` names them); none there yet is an empty card that says so.
// HOW IT MOVES: a new card every minute by default ("A new one every", or only on Next), drawn by the shared randomizer from
// what this person has been shown (2026-12-26, shown.js): nothing comes back until everything has been shown, on any of their
// panels here, and it opens on something new. Next / Previous / Read it are buttons,
// and the verbs `next`, `prev`, `select` (read it aloud) for a switch or a voice.
// READ ALOUD: OFF by default, argued. FOR on: a card nobody can read is no card. AGAINST, and it wins as the default: a panel
// that talks every minute on its own interrupts everything else on the screen (a call, a video, the board); "Read it" (and
// `select`) says it on request, and the row turns it on for a screen where a voice is wanted.

import { isoWords, datesInText } from '../date_words.js';
import { registerModule } from '../module.js';
import { arrive } from '../page_motion.js';
import { createPorts } from '../ports.js';
import { find, itemLine, proverbOf, sayingOf, writtenAs, inLanguage, RESEARCH_KINDS, whenKnownWords, placeWords } from '../research_index.js';
// (2026-11-23) The loader moved to research_load.js, shared with the word games; re-exported for the suites.
import { loadResearch, sharedResearch, forgetResearchForTest } from '../research_load.js';
import { createWordLevel } from '../word_filter.js';
import { watchPersonStart } from '../person_start.js';
import { creditWords } from '../definition_credit.js';
import { historyHub, areasOf } from '../history_hub.js';
import { toPlace } from '../to_place.js';
import { originHtml, withOrigin, loadOrigins } from '../word_origin.js';   // where a word came from (row 2.907)
import { spellAloud } from '../spell_aloud.js';
import { askButton, ASK_LABEL, listenForAsk, factsFromAsked, ASK_FIELD, ASKED_PACK_PREFIX } from '../ask_more.js';   // "Ask for more" (row 2.710)
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';   // its buttons on the bar while it is picked
import { linksOpenHere } from '../page_links.js';
import { createShown, shownKey } from '../shown.js';
import { createStars, starMode, STAR_FIELD } from '../stars.js';   // a star for an interesting one, and more like it
import { createFactPoints, FACT_POINTS_FIELD, readingKind } from '../fact_points.js';   // a point for one opened by a press
export { loadResearch, forgetResearchForTest };

export const DYK_TYPE = 'didyouknow';
// "It should send a signal like, hey, I changed facts" (Mike, 2026-12-28, row 2.878): on its own timer and on a press alike.
export const DYK_PORTS = [
  { id: 'changed', direction: 'out', class: 'event', type: 'signal', label: 'A new one is showing' },
  { id: 'words', direction: 'out', class: 'continuous', type: 'text', label: 'What it says' },
];
// (2026-12-22, row 2.714) VERSES: "Bible verse of the day and things like that. Setting on your Did You Know." Only when chosen
// here, never mixed into "Facts, quotes and words": a screen that asked for facts did not ask for scripture. ONE A DAY, the same
// on every screen, changing at midnight, so there is no Next: a verse of the day that moves on every minute is not one.
export const DYK_SHOW = Object.freeze(['all', 'fact', 'quote', 'word', 'proverb', 'verse']);
// (2026-12-30, row 2.907; Mike: "that could be a cool category, like folk wisdom") PROVERBS ARE IN THE MIX, where a verse is not: a saying
// about fish or neighbors asks nothing of anybody, and there are about fifty beside some fifteen hundred other cards.
const MIXED_KINDS = Object.freeze([...RESEARCH_KINDS, 'proverb']);
// Which Bible. Douay-Rheims is the default (Mike, 2026-12-22), and it is out of copyright: the 1899 American Edition of Challoner's
// revision (John Murphy Company, Baltimore), as eBible.org gives it (engDRA). A pack's `translation` is one of these names exactly.
export const DYK_BIBLES = Object.freeze(['any', 'Douay-Rheims', 'King James Version']);
// Every minute, argued: a fact or a quote is read in well under a minute, and a screen people glance at changes often enough
// to be worth a glance; slower for a panel that sits in a corner, never faster than 15 s (a card must be readable).
export const DYK_EVERY = Object.freeze([0, 15000, 30000, 60000, 120000, 300000, 900000]);
// (2026-12-30, row 2.907) A map and a line through time beside a card that has a place or a date (fact_where.js). It was from the bar by default,
// because they take half the panel and most panels are small. 2027-01-02 (Mike: "we're just not putting them on"): by themselves where there is
// room. AGAINST: a slower machine has a map to draw with many of the cards; "only when asked" is one row away.
export const DYK_MAP_DATES = Object.freeze(['room', 'press', 'always']);
export const DYK_DEFAULTS = Object.freeze({ show: 'all', topics: '', wordLevel: 'auto', onlyChecked: true, everyMs: 60000,
  readAloud: false, showSource: true, sameOrder: false, showAsk: true, bible: 'Douay-Rheims', mapDates: 'room', leads: false, onlyDated: false, star: STAR_FIELD.default, factPoints: FACT_POINTS_FIELD.default });
// The credit that stands whatever the row says (note FV): where the words' meanings come from.
export const DYK_CREDITS = 'Word meanings are based on Open English WordNet 2025 (Global WordNet Association, CC BY 4.0), reworded.';

export const DYK_SETTINGS = [
  { key: 'show', label: 'Show only these', kind: 'choice', default: 'all', level: 'essential',
    options: [{ value: 'all', label: 'Facts, quotes, words, and folk wisdom' }, { value: 'fact', label: 'Facts' },
      { value: 'quote', label: 'Quotes' }, { value: 'word', label: 'Words' }, { value: 'proverb', label: 'Folk wisdom' }, { value: 'verse', label: 'Bible verse of the day' }],
    note: 'The verse of the day stays all day and changes at midnight.' },
  { key: 'everyMs', label: 'A new one every', kind: 'choice', default: 60000, level: 'standard',
    options: DYK_EVERY.map((ms) => ({ value: ms, label: ms === 0 ? 'Only when Next is pressed'
      : ms < 60000 ? `${ms / 1000} seconds` : ms === 60000 ? '1 minute' : `${ms / 60000} minutes` })) },
  { key: 'topics', label: 'Which topics', kind: 'text', default: '', level: 'standard', maxLength: 200,
    placeholder: 'space, animals', note: 'Topics or tags, separated by commas. Empty: all of them.' },
  { key: 'wordLevel', label: 'Words: which level', kind: 'choice', default: 'auto', level: 'standard',
    options: [{ value: 'auto', label: 'At their starting level for games' }, { value: 'all', label: 'All levels' }, { value: '4-6', label: '4 to 6 (leave out the basic words)' },
      { value: '1-3', label: '1 to 3 (basic words only)' }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: n,
      label: n === 1 ? '1 (first words)' : n === 6 ? '6 (rare words)' : String(n) }))],
    note: 'Also when words are mixed in with facts and quotes. At their starting level: an adult gets levels 5 and 6. '
      + 'Nobody has said who they are: all levels. It is set on their card on Your people, or on the People tab.' },
  { key: 'bible', label: 'Verse of the day: which Bible', kind: 'choice', default: 'Douay-Rheims', level: 'standard',
    options: DYK_BIBLES.map((b) => ({ value: b, label: b === 'any' ? 'Whichever has been checked' : b })) },
  { key: 'readAloud', label: 'Read each one aloud', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Read it' },
  { key: 'showSource', label: 'Say where it came from', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: DYK_CREDITS },
  { key: 'mapDates', label: 'Map and dates', kind: 'choice', default: 'room', level: 'standard',
    options: [{ value: 'room', label: 'When there is room for them' }, { value: 'press', label: 'Only when asked, from the bar' }, { value: 'always', label: 'Always, however small the panel is' }],
    note: 'A map with the place on it, and a timeline with what else was happening then. A card with neither shows neither. With room, they are beside the card between rounds of a game too.' },
  { key: 'leads', label: 'Map, timeline, and notes beside it', default: false, level: 'standard', onLabel: 'Show what this card is about', offLabel: 'Go their own way',
    note: 'For a dashboard with Map of history, What else was happening, or a Timeline that shows what Through history has chosen. Pressing something there shows it here.' },
  { key: 'onlyDated', label: 'Which ones', default: false, level: 'standard', onLabel: 'Only ones with a date', offLabel: 'All of them',
    note: 'For a timeline beside it. Words and most quotes have no date yet.' },
  STAR_FIELD,
  FACT_POINTS_FIELD,
  ASK_FIELD,
  PANEL_BUTTONS_FIELD,
  { key: 'onlyChecked', label: 'Only checked facts and quotes', default: true, level: 'advanced', onLabel: 'Yes', offLabel: 'No',
    note: 'Every fact and quote is checked against a source. One the check found wrong is never shown, whatever this says.' },
  // (2026-11-22, row 2.282; Mike: "It should use the shuffle feature.") Off, the default: the shared randomizer (shown.js).
  // On: every screen walks one order (two screens side by side agree, a class can follow along). AGAINST on as the default:
  // the same panel showed the same cards in the same order.
  { key: 'sameOrder', label: 'Same order on every screen', default: false, level: 'advanced', onLabel: 'Yes',
    offLabel: 'No, shuffled', note: 'Shuffled: nothing comes round again until everything has been shown. What was shown is remembered on this device, not on the site.' },
];

/** The settings in force, every value checked. PURE. */
export function dykConfig(s = {}) {
  const c = { ...DYK_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  if (!DYK_SHOW.includes(c.show)) c.show = 'all';
  if (!DYK_BIBLES.includes(c.bible)) c.bible = 'any';
  if (!DYK_MAP_DATES.includes(c.mapDates)) c.mapDates = DYK_DEFAULTS.mapDates;
  c.everyMs = DYK_EVERY.includes(Number(c.everyMs)) ? Number(c.everyMs) : DYK_DEFAULTS.everyMs;
  const lv = Number(c.wordLevel);
  if (!WORD_RANGES[c.wordLevel]) c.wordLevel = c.wordLevel === 'all' ? 'all' : Number.isInteger(lv) && lv >= 1 && lv <= 6 ? lv : 'auto';
  c.topics = typeof c.topics === 'string' ? c.topics : '';
  c.onlyChecked = c.onlyChecked !== false; c.readAloud = c.readAloud === true; c.showSource = c.showSource !== false;
  c.leads = c.leads === true; c.onlyDated = c.onlyDated === true;
  c.star = starMode(c);
  c.sameOrder = c.sameOrder === true; c.showAsk = c.showAsk !== false;
  c.factPoints = FACT_POINTS_FIELD.options.some((o) => o.value === Number(c.factPoints)) ? Number(c.factPoints) : FACT_POINTS_FIELD.default;
  return c;
}

// (2026-12-23, row 2.725; Mike: a word like "eating" is for children or somebody relearning words, and other people would not want it
// "mixed into their did you know".) Two ranges beside the single levels.
// (2026-12-26, row 2.756; Mike, an adult, got "apple" between rounds of Word Hands: "it could go the same way with the did you know".)
// The rows above did it only for somebody who found them, so the default now follows the person's starting level for games
// (person_start.js), as the word games do. The levels, argued from the words in them: 1 to 3 are first words ("apple", "coat",
// "rain"), 4 is school words ("imagine", "routine"), 5 and 6 are the ones an adult may not have met ("palpable", "nadir"). AGAINST
// leaving 4 out for an adult: a third fewer words. The facts and quotes beside them stay, and "4 to 6" is one row away.
// Nobody has said who they are: every level, as before. Only words are held to it: the easy facts are news to an adult too.
const LEVELS_AT_START = Object.freeze({ 'very easy': [1, 2, 3], easy: [2, 3, 4], medium: [4, 5], hard: [5, 6] });
const WORD_RANGES = Object.freeze({ '1-3': [1, 2, 3], '4-6': [4, 5, 6] });
/** Whether a card may show at this word level: only words are held to it, so facts and quotes in the mix stay. PURE. */
export function atWordLevel(item, wordLevel, start = null) {
  if (item.kind !== 'word' || wordLevel === 'all') return true;
  // A word with no level (from a pack that gives none) is not known to be too simple, so it stays.
  if (wordLevel === 'auto') return !LEVELS_AT_START[start] || item.level == null || LEVELS_AT_START[start].includes(item.level);
  return (WORD_RANGES[wordLevel] || [wordLevel]).includes(item.level);
}

/** The question this panel asks of the index. `wordsAllowed`: the screen's "Words the games may use" (note GN). PURE. */
export function dykQuery(cfg, seed, { wordsAllowed } = {}) {
  const tags = cfg.topics.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  return { panel: DYK_TYPE, kind: cfg.show === 'all' ? [...MIXED_KINDS] : cfg.show, onlyChecked: cfg.onlyChecked, seed,
    ...(wordsAllowed ? { wordsAllowed } : {}),
    ...(tags.length ? { tags } : {}), ...(cfg.wordLevel !== 'all' && cfg.wordLevel !== 'auto' && (cfg.show === 'word') ? { level: WORD_RANGES[cfg.wordLevel] || cfg.wordLevel } : {}) };
}

/** Which day it is where the screen is, as a count of days. From the calendar date, so it turns over at local midnight. PURE. */
export const dayNumber = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
/** Today's one Bible verse from the checked ones, or []. Lines from other traditions are the history panels' (row 2.714). In the packs' own order, so every screen agrees; round again after the last. PURE. */
export function verseOfDay(index, cfg, now) {
  const all = find(index, { ...dykQuery(cfg), seed: undefined }).filter((v) => !v.tradition && (cfg.bible === 'any' || v.translation === cfg.bible));
  return all.length ? [all[dayNumber(now) % all.length]] : [];
}

/** Why there is no verse: these topics have none, this Bible has none, or there are none at all. PURE. */
export function noVerseWords(index, cfg) {
  if (cfg.topics && verseOfDay(index, { ...cfg, topics: '' }, new Date(0)).length) return 'No Bible verses on these topics. Change “Which topics” in the settings, or leave it empty for all of them.';
  if (cfg.bible !== 'any' && verseOfDay(index, { ...cfg, topics: '', bible: 'any' }, new Date(0)).length) return `No verses from the ${cfg.bible} here yet. Another Bible can be chosen in the settings.`;
  return 'No Bible verses to show yet. Each one is checked against its Bible first, and none has been yet.';
}

/** A steady seed from a name (FNV-1a). "Same order on every screen" seeds from the module's name, so screens agree. PURE. */
export function seedOf(id) {
  let h = 2166136261;
  for (const ch of String(id || DYK_TYPE)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---- the packs: research_load.js (one fetch per page, shared with the word games) ----------------------------------

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND_HEAD = { fact: 'Did you know?', quote: 'A quote', word: 'A word', proverb: 'Folk wisdom', verse: 'Bible verse of the day' };

/** One card's inner HTML. PURE. */
/** `goTo`: there is a map for the place to be shown on, and this is what its panel listens for (to_place.js). */
export function cardHtml(item, { showSource = true, goTo = '', head = '' } = {}) {
  if (!item) return '';
  let body = '';
  if (item.kind === 'quote') {
    body = `<blockquote class="dyk-text">“${esc(item.text)}”</blockquote>`
      + `<p class="dyk-who">${esc(item.speaker)}${item.work ? `, <i>${esc(item.work)}</i>` : ''}${item.year ? ` (${esc(item.year)})` : ''}</p>`;
  } else if (item.kind === 'proverb') {
    const was = writtenAs(item);
    body = `<blockquote class="dyk-text">“${esc(sayingOf(item))}”</blockquote><p class="dyk-who" data-dyk-people>${esc(proverbOf(item))}</p>`
      + (was ? `<p class="dyk-example" data-dyk-original>In its own words: <span translate="no">“${esc(was)}”</span></p>` : '')
      + (item.means ? `<p class="dyk-when" data-dyk-means>What it means: ${esc(inLanguage(item.means))}</p>` : '')
      + (item.note ? `<p class="dyk-when" data-dyk-note>${esc(item.note)}</p>` : '');
  } else if (item.kind === 'verse') {
    body = `<blockquote class="dyk-text">${esc(item.text)}</blockquote><p class="dyk-who" data-dyk-ref>${esc(item.reference)} (${esc(item.translation)})</p>${item.note ? `<p class="dyk-when" data-dyk-note>${esc(item.note)}</p>` : ''}`;
  } else if (item.kind === 'word') {
    body = `<p class="dyk-word">${esc(item.word)}</p>`
      + (item.formOf ? `<p class="dyk-pos">a form of “${esc(item.formOf)}”</p>` : '')
      + (item.senses || []).map((s, i, all) => `${s.of && s.of !== all[i - 1]?.of ? `<p class="dyk-pos">a form of “${esc(s.of)}”</p>` : ''}`
        + `<p class="dyk-sense">${s.partOfSpeech ? `<i>${esc(s.partOfSpeech)}</i>: ` : ''}${esc(s.definition)}</p>${s.example ? `<p class="dyk-example">“${esc(s.example)}”</p>` : ''}`).join('')
      + (item.partOfSpeech ? `<p class="dyk-pos">${esc(item.partOfSpeech)}</p>` : '')
      + (item.definition ? `<p class="dyk-text">${esc(item.definition)}</p>` : '')
      + (item.example ? `<p class="dyk-example">“${esc(item.example)}”</p>` : '');
  } else {
    body = `<p class="dyk-text">${esc(datesInText(item.text))}</p>`
      // (note GN, `true_as_of`) A fact that can change says when it was true, rather than state an old number as today's.
      + (item.trueAsOf ? `<p class="dyk-asof" data-dyk-asof>As of ${esc(asOfWords(item.trueAsOf))}</p>` : '');
  }
  // (notes GZ, HC 2, 2026-11-28) When it happened, in words at its own precision ("1896", "about 1500", "the 16th century"). A
  // quote that already shows its year shows no second date; a word's date is when it was first recorded.
  const ww = item.when && !(item.kind === 'quote' && item.year) ? whenKnownWords(item.when) : '';
  const when = ww ? `<p class="dyk-when" data-dyk-when>${{ word: 'First recorded', proverb: 'Written down' }[item.kind] || 'When'}: ${esc(ww)}</p>` : '';
  const where = item.place ? `<p class="dyk-when" data-dyk-where>Where: ${goTo ? toPlace(placeWords(item.place), goTo) : esc(placeWords(item.place))}</p>` : '';
  const credit = showSource ? creditWords(item) : '';
  const src = credit ? `<p class="dyk-source" data-dyk-source>${esc(credit)}</p>` : '';
  return `<p class="dyk-head">${esc(head ? head : item.kind === 'verse' && item.tradition ? item.tradition : KIND_HEAD[item.kind] || '')}</p>${body}${when}${where}${item.kind === 'word' ? originHtml(item) : ''}${src}`;
}

// *** THE CREDIT (note FV, 2026-11-08). *** A word's meaning is REWORDED from its source, so it says "based on ... reworded" with
// the source's title and licence: Open English WordNet is CC BY 4.0, which asks for the credit, the licence and a note that it
// was changed. A fact's source is what it was checked against, so it says "From". With "Say where it came from" off, the
// module's own credits still name it (`DYK_CREDITS`, the row's note and ATTRIBUTIONS.md).
// The words are definition_credit.js's, which every game that shows a meaning uses.

/** "2024", "2024-03" or "2024-03-09" as words: "2024", "March 2024", "March 9, 2024". PURE. */
export const asOfWords = (v) => isoWords(v);

/** What is read aloud for a card: a quote with who said it; a word, spelled, then what it means; a fact, with when it was true. PURE. */
export function cardWords(item) {
  if (!item) return '';
  // (2026-12-23, row 2.725; Mike: "when read by audio, it should be spelled".) The word, its letters, what kind of word it is, then
  // each meaning. The kind is said again only when it changes. The letters as spell_aloud.js says them.
  if (item.kind === 'word') {
    const senses = item.senses || [];
    const kinds = senses.map((s, i) => (s.partOfSpeech && s.partOfSpeech !== senses[i - 1]?.partOfSpeech ? s.partOfSpeech : ''));
    return [item.word, spellAloud(item.word),
      ...senses.flatMap((s, i) => [kinds[i], s.definition]), item.partOfSpeech, item.definition, item.example]
      .filter(Boolean).map((t) => String(t).replace(/\.\s*$/, '')).join('. ') + '.';
  }
  if (item.kind === 'verse') return `${item.text} ${item.reference}.`;
  if (item.kind === 'proverb') return [sayingOf(item), `${proverbOf(item)}.`, inLanguage(item.means)].filter(Boolean).join(' ');
  const line = itemLine(item).replace(/[“”]/g, '');
  return item.kind === 'fact' && item.trueAsOf ? `${line} As of ${asOfWords(item.trueAsOf)}.` : line;
}

/**
 * The panel, apart from the module runtime (the suites drive this). `getIndex()` resolves an index; `say(text)` speaks;
 * `near(item)`: those to show first, while one of them is new to this person. `pool(index, wordsAllowed)`: what there is, in place of the panel's own choice.
 * `state` is `{ get, set }` (the panel's own row: its settings). `shown`: what this person has been shown (shown.js).
 */
export function mountDidYouKnow(mount, { getIndex, state, say = () => {}, instanceId = DYK_TYPE, rand = Math.random, shown = createShown({}, DYK_TYPE, { rand }),
  wordsAllowed = () => null, start = () => null, askHtml = () => '', facts = null, stars = null, showStar = true, bar = null, onChanged = () => {}, linksOpen = () => false, openMore = null, near = null, pool = null, head = '', maps = true, within = null, hub = null, origins = null, loadWhere = () => import('../fact_where.js'), now = () => new Date(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let index = null;
  let base = null;       // the site's packs
  let extra = [];        // the facts from what this login asked for (row 2.710), once a person has passed them
  const joined = () => (base ? { ...base, items: extra.length ? [...(base.items || []), ...extra] : base.items } : null);
  let list = [];
  let words = null, asking = null;
  let timer = null;
  let torn = false;
  // MORE ABOUT THE VERSE (row 2.714; verse_more.js): in the card's place until Back, for a verse that has more. Loaded at the press.
  let more = null;       // { id, view }
  const canMore = (it) => cfg().show === 'verse' && it?.more === true;
  function closeMore({ focus = false } = {}) {
    if (!more) return;
    const was = more; more = null;
    was.view?.destroy();
    render();
    if (focus) mount.querySelector?.('[data-dyk-act="more"]')?.focus?.();
  }
  async function showMore() {
    const it = current();
    if (torn || more || !canMore(it)) return;
    facts?.opened(it);
    const mine = more = { id: it.id, view: null };
    bar?.changed();
    try {
      const mountVerseMore = openMore || (await import('../verse_more.js')).mountVerseMore;
      if (torn || more !== mine) return;
      mine.view = mountVerseMore(mount, { item: it, onlyChecked: cfg().onlyChecked, linksOpen, say, onClose: () => closeMore({ focus: true }) });
      mount.querySelector?.('[data-vm-back]')?.focus?.();
      await mine.view.ready;
    } catch (err) { console.error('didyouknow: more', err); if (more === mine) closeMore(); }
  }
  // THE MAP AND THE DATES (row 2.907; fact_where.js): beside the card, which stays up. Opened by a press it is for that card, and the next one
  // closes it. "Always" opens it for each that has a place or a date. A verse with more to say has its own (above). `maps: false`: neither, ever.
  // BY THEMSELVES, WHERE THERE IS ROOM (Mike, 2027-01-02: "I think a lot of [the facts] have the timeline and map, but we're just not putting them
  // on", the default now). Room is measured, not guessed: the words still fit beside them, and each has its least height. With room for one
  // it is the map, because the card says the date already. In a game (`maps: 'room'`) they only come by themselves: there is no bar to ask from.
  let openFor = null, shutFor = null;    // the card they were pressed open on, and the one they were put away from
  let side = null;       // { id, parts, el, view }
  const hasWhere = (it) => !!maps && !leads() && !!it && !canMore(it) && !!(it.place || it.when);
  const partsOf = (it) => [it.place ? 'place' : '', it.when ? 'when' : ''].filter(Boolean);
  const allShown = (it) => side?.id === it.id && side.parts.length === partsOf(it).length;
  const whereLabel = (it) => { const what = it.place && it.when ? 'map and dates' : it.place ? 'map' : 'dates';
    return allShown(it) ? `Hide ${what}` : what.charAt(0).toUpperCase() + what.slice(1); };
  const whereAsked = (it) => maps === true && hasWhere(it) && cfg().mapDates !== 'always';
  function dropSide() { side?.view?.destroy(); side = null; }
  // The least heights are modules.css .fw-map's and .fw-line's, with the small words under each (one line, and two); narrower than this, the line's years run into each other.
  const LEAST = { place: 110 + 22, when: 150 + 40 }, LEAST_WIDE = 240;
  const least = (parts) => parts.reduce((n, p) => n + LEAST[p], 0);
  // In a game the card is as high as its words (modules.css .br-card), so the box has its own height, and there is room when nothing around it, up to the
  // game's own panel (`within`), has more in it than it can show.
  const fits = (card, el, parts) => {
    if (el.clientWidth < LEAST_WIDE) return false;
    if (!within) return card.scrollHeight <= card.clientHeight + 1 && el.clientHeight >= least(parts);
    if (!within.contains(mount)) return false;
    for (let e = mount.parentElement; e; e = e.parentElement) { if (e.clientHeight && e.scrollHeight > e.clientHeight + 1) return false; if (e === within) break; }
    return true;
  };
  const sizeNow = () => [mount.clientWidth, mount.parentElement?.clientWidth, mount.parentElement?.clientHeight].join(' ');
  let seatedAt = '';
  /** Puts the map and the dates beside the card that is drawn, or takes them away. A box that is there already is kept, so its map is not loaded again. */
  function seat(it) { place(it); seatedAt = sizeNow(); }
  function place(it) {
    const card = mount.querySelector?.('[data-dyk-card]');
    if (!card) { dropSide(); return; }
    card.parentElement.classList.contains('dyk-both') && card.parentElement.replaceWith(card);
    const all = hasWhere(it) ? partsOf(it) : [], asked = !!it && openFor === it.id, set = cfg().mapDates;
    const always = set === 'always' && maps === true;
    const ways = !all.length ? [] : asked || always ? [all] : set === 'press' || shutFor === it.id ? [] : all.length > 1 ? [all, ['place']] : [all];
    const both = mount.ownerDocument.createElement('div');
    both.className = 'dyk-both';
    for (const parts of ways) {
      const same = side?.id === it.id && side.parts.join() === parts.join();
      const el = same ? side.el : mount.ownerDocument.createElement('div');
      if (!same) { el.className = 'fw'; el.setAttribute('data-dyk-where-box', ''); }
      if (!both.parentNode) { card.replaceWith(both); both.append(card); }
      if (within) el.style.minHeight = `${least(parts)}px`;
      both.append(el);
      if (asked || always || fits(card, el, parts)) { if (!same) fill(it, parts, el); label(it); return; }
      el.remove();
    }
    if (both.parentNode) both.replaceWith(card);
    dropSide();
    label(it);
  }
  const label = (it) => { const b = mount.querySelector?.('.dyk > .dyk-bar [data-dyk-act="where"]'); if (b && it) b.textContent = whereLabel(it); };
  function fill(it, parts, el) {
    dropSide();
    const mine = side = { id: it.id, parts, el, view: null };
    let allowed = null;
    try { allowed = wordsAllowed(); } catch { allowed = null; }
    const item = { ...it, ...(parts.includes('place') ? {} : { place: null }), ...(parts.includes('when') ? {} : { when: null }) };
    Promise.resolve().then(loadWhere).then((mod) => { if (!torn && side === mine) mine.view = mod.mountFactWhere(el, { item, index, wordsAllowed: allowed, now }); })
      .catch((err) => { console.error('didyouknow: map and dates', err); if (side === mine) el.textContent = 'The map and dates did not load.'; });
  }
  // A panel made bigger or smaller, or one that had no size yet when its card was drawn.
  const watch = maps && typeof ResizeObserver === 'function' && mount ? new ResizeObserver(() => {
    if (torn || more || sizeNow() === seatedAt) return;
    seat(current());
    bar?.changed();
  }) : null;
  watch?.observe(mount);
  // A PLACE NAME PRESSED (Mike, 2026-12-30: "maybe clicking on, any location in the text could center the map"): the map beside the card, or this
  // dashboard's, goes there; with none open, this opens it. Only the place an item gives as its own: a town in the middle of a sentence is
  // only a word here, and guessing which Cambridge it is would put some of them in the wrong country.
  const placeGoes = (it) => !!it?.place && (leads() ? hub.mapped() : maps === true && hasWhere(it));
  function goPlace() {
    const it = current();
    if (torn || more || !placeGoes(it)) return;
    if (leads()) hub.toPlace(); else if (side?.parts.includes('place')) { side.view?.center(); arm(); } else toggleWhere();
  }
  function toggleWhere() {
    const it = current();
    if (torn || more || !whereAsked(it)) return;
    const hide = allShown(it);
    openFor = hide ? null : it.id; shutFor = hide ? it.id : null;
    if (openFor) facts?.opened(it);
    render();
    arm();               // a whole turn to look at it
    mount.querySelector?.('.dyk > .dyk-bar:not([hidden]) [data-dyk-act="where"]')?.focus?.({ preventScroll: true });
  }
  const cfg = () => dykConfig(state?.get?.() || {});
  const pos = () => { const p = Number(state?.get?.()?.pos); return Number.isInteger(p) && p >= 0 ? p : 0; };
  // THE ORDER. Shuffled: each card is drawn by the shared randomizer (shown.js), and `trail` is what was shown, for Previous.
  // Same order: one seed from the module's name and the round (`round`, `pos` on the row), so every screen with it on walks the
  // same cards. Until 2026-12-26 a shuffled panel walked a seed of its own; what it had shown is carried over (`carryOver`).
  const TRAIL_MAX = 50;      // how far Previous goes back in one sitting: further than anybody steps, and it is only ids
  let trail = [], at = -1;
  const drawing = () => !cfg().sameOrder && cfg().show !== 'verse';
  const roundOf = (s) => (Number.isInteger(Number(s.round)) ? Number(s.round) : 0);
  const seedNow = () => (cfg().sameOrder ? (seedOf(DYK_TYPE) + roundOf(state?.get?.() || {})) >>> 0 : undefined);
  function take() {
    const ids = list.map((x) => x.id);
    if (!trail.length) trail = shown.lately(ids);
    const had = near ? shown.stats() : {}, close = near ? list.filter((x) => near(x) && !had[shownKey(x.id)]?.last).map((x) => x.id) : [];
    const leans = stars && cfg().star === 'more', byId = leans ? new Map(list.map((x) => [x.id, x])) : null;
    const id = shown.next(close.length ? close : ids, leans ? { factor: (i) => stars.lean(byId.get(i)) } : {});
    if (id == null) return;
    trail = [...trail, id].slice(-TRAIL_MAX);
    at = trail.length - 1;
    shown.showed(id);
  }
  /** What this panel's own shuffle had shown before the shared record: one time for each round, and the cards of this one. */
  function carryOver(ix) {
    const s = state?.get?.() || {};
    if (s.seed == null || !drawing()) return null;
    const old = allowedIn(ix, Number(s.seed) >>> 0);
    return shown.carry(old.map((x, i) => [x.id, roundOf(s) + (i <= pos() ? 1 : 0)]).filter(([, n]) => n > 0), instanceId);
  }
  function allowedIn(ix, seed) {
    let allowed = null;
    try { allowed = wordsAllowed(); } catch { allowed = null; }
    if (pool) return ix ? pool(ix, allowed) : [];
    const all = ix ? find(ix, dykQuery(cfg(), seed, { wordsAllowed: allowed })) : [];
    let who = null;
    try { who = start(); } catch { who = null; }
    const fits = all.filter((it) => atWordLevel(it, cfg().wordLevel, who));
    // Their level was not picked here, so it never empties a panel (a topic whose only words are basic ones).
    const some = !fits.length && cfg().wordLevel === 'auto' ? all : fits;
    return cfg().onlyDated ? some.filter((it) => it.when) : some;
  }
  function recompute() {
    if (cfg().show === 'verse') { list = index ? verseOfDay(index, cfg(), now()) : []; return; }
    list = allowedIn(index, seedNow());
    // Where each word came from, read once a page and only when words are shown (`origins`; word_origin.js).
    if (words) list = list.map((it) => withOrigin(it, words));
    else if (origins && !asking && list.some((it) => it.kind === 'word')) {
      asking = Promise.resolve().then(origins).then((w) => { if (torn) return; words = w; recompute(); if (current()?.origin) render(); },
        (err) => { asking = null; console.warn('didyouknow: where words came from', err); });
    }
    if (drawing() && list.length && !own()) take();
  }
  // LEADING THE HISTORY PANELS (row 2.907; Mike, 2026-12-30: "split it out into separate modules if you want them on the same dashboard").
  // They follow one choice (history_hub.js), and this card is it. What somebody presses there shows here as a `guest`, until the next card.
  let guest = null, led = false;
  const leads = () => !!hub && cfg().leads && cfg().show !== 'verse';
  function lead() { if (!torn && leads() && current()) { led = true; hub.lead(current()); } }
  function follow() {
    const it = leads() && led ? hub.current() : null;
    if (torn || !it || it.id === current()?.id) return;
    guest = words ? withOrigin(it, words) : it;
    render(); arm(); onChanged(current());
  }
  const offHub = hub ? [hub.subscribe(follow), hub.onTouch(() => { if (leads()) arm(); })] : [];
  /** This panel's own card, under any guest. */
  function own() {
    if (drawing()) return list.find((x) => x.id === trail[at]) || null;
    return list.length ? list[pos() % list.length] : null;
  }
  function current() { return guest || own(); }
  /** The star's button for the card that is up, or null where there is none. Any card can have one, the verse of the day too. */
  const starFor = (it) => (stars && it && cfg().star !== 'off' ? stars.button(it) : null);
  const starOf = (it) => (showStar ? starFor(it) : null);      // `showStar: false`: whoever shows the card has the button (mountNextFact)
  // A star is not a press that says somebody is reading, and it does not move the card on or hold it.
  function toggleStar() { const it = current(); if (!torn && starFor(it)) stars.toggle(it); }
  // "Not for me", wherever the star is. The card stays up with it lit, so a slip is seen and the same press takes it off.
  const lessFor = (it) => (starFor(it) ? stars.lessButton(it) : null);
  const lessOf = (it) => (showStar ? lessFor(it) : null);
  function toggleLess() { const it = current(); if (!torn && lessFor(it)) stars.toggleLess(it); }
  const offStars = stars ? stars.subscribe(() => { if (!torn && !more) render(); }) : () => {};
  /** The card before this one, of those that may still show, or -1. */
  const before = () => trail.findLastIndex((id, i) => i < at && list.some((x) => x.id === id));
  const canPrev = () => !drawing() || !!guest || before() >= 0;
  function arm() {
    if (timer != null) { clearTimer(timer); timer = null; }
    if (!torn && cfg().show === 'verse') {
      // To just past the next midnight here; drawn, never read out, because a voice at midnight wakes people.
      const t = now();
      const next = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 0, 0, 1);
      timer = setTimer(() => { timer = null; recompute(); render(); arm(); }, Math.max(1000, next - t));
      return;
    }
    const ms = cfg().everyMs;
    if (torn || !ms || list.length < 2) return;
    timer = setTimer(() => { timer = null; move(1, { auto: true }); }, ms);
  }
  function render() {
    if (torn || !mount) return;
    const it = current();
    const c = cfg();
    // The same verse is still up (a setting changed, the day did not): what is open stays open.
    if (more) { if (canMore(it) && it.id === more.id) return; const old = more; more = null; old.view?.destroy(); }
    const empty = !index ? 'Finding facts…'
      : c.show === 'verse' ? noVerseWords(index, c)
      : `No ${c.show === 'all' ? 'facts, quotes or words' : { fact: 'facts', quote: 'quotes', word: 'words', proverb: 'folk wisdom' }[c.show]} to show here yet${c.onlyChecked && c.show !== 'word' ? ': only checked ones are shown, and none has been checked yet' : ''}.`;
    mount.innerHTML = `<div class="dyk" data-dyk>
      <div class="dyk-card" aria-live="polite" data-dyk-card${it ? ` data-note-item="${esc(it.kind)}" data-note-source="${esc(creditWords(it))}"` : ''}>${it ? cardHtml(it, { head, showSource: c.showSource, goTo: placeGoes(it) ? 'data-dyk-act="place"' : '' }) : `<p class="dyk-empty" data-dyk-empty>${esc(empty)}</p>`}</div>
      <div class="dyk-bar"${bar && !bar.here() ? ' hidden' : ''}>
        ${c.show === 'verse' ? '' : `<button type="button" data-dyk-act="prev"${list.length > 1 && canPrev() ? '' : ' disabled'}>Previous</button>`}
        <button type="button" data-dyk-act="say"${it ? '' : ' disabled'}>Read it</button>
        ${canMore(it) ? '<button type="button" data-dyk-act="more">More about this verse</button>' : ''}
        ${whereAsked(it) ? `<button type="button" data-dyk-act="where">${whereLabel(it)}</button>` : ''}
        ${starOf(it) ? `<button type="button" data-dyk-act="star" aria-pressed="${starOf(it).on}" title="${esc(starOf(it).title)}">${esc(starOf(it).label)}</button>` : ''}
        ${c.show === 'verse' ? '' : `<button type="button" data-dyk-act="next"${list.length > 1 ? '' : ' disabled'}>Next</button>`}
        ${lessOf(it) ? `<button type="button" data-dyk-act="less" aria-pressed="${lessOf(it).on}" title="${esc(lessOf(it).title)}">${esc(lessOf(it).label)}</button>` : ''}
        ${askHtml(c)}
      </div></div>`;
    seat(it);
    bar?.changed();
  }
  /** The same buttons for the bar under the screen (panel_buttons.js), in the order of the ones above. Next and Previous say of what:
   *  the bar can have a Next of its own beside them. */
  function buttons() {
    const it = current(), verse = cfg().show === 'verse', one = list.length < 2;
    const what = { fact: 'fact', quote: 'quote', word: 'word', proverb: 'saying' }[cfg().show] || 'card';
    return [
      ...(verse ? [] : [{ key: 'prev', label: `Previous ${what}`, title: 'the one before this', off: one || !canPrev(), does: 'prev' }]),
      { key: 'say', label: 'Read it', title: 'read it aloud', off: !it },
      ...(canMore(it) && !more ? [{ key: 'more', label: 'More about this verse', title: 'more about this verse' }] : []),
      ...(whereAsked(it) && !more ? [{ key: 'where', label: whereLabel(it), title: 'where it was, and what else was happening then' }] : []),
      ...(starOf(it) && !more ? [starOf(it)] : []),
      ...(verse ? [] : [{ key: 'next', label: `Next ${what}`, title: 'the one after this', off: one, does: 'next' }]),
      ...(lessOf(it) && !more ? [lessOf(it)] : []),
    ];
  }
  function sayNow() { const it = current(); if (it) { try { say(cardWords(it)); } catch (err) { console.error('didyouknow: say', err); } } }
  /** "Read it", or `select`: a press on the card that is up, so it counts as opening it. */
  function sayPressed() { facts?.opened(current()); sayNow(); }
  function move(d, { auto = false } = {}) {
    if (!list.length) return;
    openFor = shutFor = null;
    // Previous, from one that was pressed on another panel, goes back to the card that was up.
    const back = !!guest && d < 0;
    const to = pos() % list.length + (back ? 0 : d);
    guest = null;
    if (drawing()) {
      const on = trail.findIndex((id, i) => i > at && list.some((x) => x.id === id));
      if (d > 0) { if (on >= 0) at = on; else take(); } else if (!back) { if (before() >= 0) at = before(); else return; }
    } else if (to >= list.length && list.length > 1) {
      // A ROUND IS OVER: everything has been shown. A new order, and its first card is never the one just shown.
      const was = current()?.id;
      const s = state?.get?.() || {};
      state?.set?.({ round: roundOf(s) + 1, pos: 0 });
      recompute();
      if (list[0]?.id === was) state?.set?.({ pos: 1 });
    } else {
      // Previous from the first card goes to the last of this round, never into a new one.
      state?.set?.({ pos: ((to % list.length) + list.length) % list.length });
    }
    render();
    arrive(mount.querySelector?.('[data-dyk-card]'), 'textIn');      // a new card; one drawn again for a setting does not move
    // Opened by a press, it can be worth a point (fact_points.js); one that came by itself is not.
    if (auto) facts?.closed?.(); else facts?.opened(current());
    onChanged(current());
    lead();
    if (cfg().readAloud) sayNow();     // on a press and on the timer alike: "Read each one aloud" means each
    arm();
    return auto;
  }
  const onClick = (e) => {
    const b = e.target?.closest?.('[data-dyk-act]');
    const act = b?.getAttribute('data-dyk-act');
    if (!b || b.disabled) return;
    if (act === 'star' || act === 'less') { if (act === 'star') toggleStar(); else toggleLess(); mount.querySelector?.(`.dyk > .dyk-bar:not([hidden]) [data-dyk-act="${act}"]`)?.focus?.({ preventScroll: true }); } else if (act === 'next') move(1); else if (act === 'prev') move(-1); else if (act === 'say') sayPressed(); else if (act === 'more') showMore(); else if (act === 'where') toggleWhere(); else if (act === 'place') goPlace();
  };
  mount?.addEventListener?.('click', onClick);
  render();
  // The record first: drawn without it, the last card shown could come straight back.
  const ready = Promise.all([Promise.resolve().then(() => getIndex()), shown.ready]).then(async ([ix]) => {
    if (torn) return;
    const carried = carryOver(ix);
    if (carried) await carried.catch(() => null);
    if (torn) return;
    base = ix; index = joined();
    recompute(); render(); lead(); arm(); },
    () => { if (torn) return; base = { items: [] }; index = joined(); recompute(); render(); });
  return {
    // A switch's Next opens a verse's "more" and goes through its parts, then back to the verse: there is no next verse until tomorrow.
    next: () => (more ? more.view?.next() : canMore(current()) ? showMore() : move(1)),
    prev: () => (more ? more.view?.prev() : move(-1)),
    say: () => (more ? more.view?.say() : sayPressed()),
    more: showMore, where: toggleWhere, star: toggleStar, starButton: () => starFor(current()), less: toggleLess, lessButton: () => lessFor(current()), buttons,
    showButtons() { const el = mount.querySelector?.('.dyk > .dyk-bar'); if (el && !more) el.hidden = !!bar && !bar.here(); },
    moreView: () => more?.view || null,
    /** The settings changed: the list and the timer follow, and the card shown stays when it still may be. */
    refresh() { if (!leads()) guest = null; recompute(); render(); lead(); arm(); },
    /** The facts from what was asked for (a new list replaces the last). */
    setExtra(items) { extra = Array.isArray(items) ? items : []; if (!base || torn) return; index = joined(); recompute(); render(); arm(); },
    current, size: () => list.length, ready, extra: () => extra,
    destroy() { torn = true; offStars(); for (const off of offHub) off(); watch?.disconnect(); dropSide(); more?.view?.destroy(); more = null; if (timer != null) clearTimer(timer); timer = null; mount?.removeEventListener?.('click', onClick); },
  };
}

// THE NEXT ONE, FOR A GAME THAT OFFERS ONE (row 2.756; Mike, 2026-12-24: "it would take your pool into account and your
// randomizer, so what you've seen ... whatever the next one your ... did you know probably would have shown you"). It is drawn from the
// same record as their Did you know panels (shown.js), so neither repeats the other. The pool is that of a panel on the same page,
// else what they last chose on any Did you know panel of theirs (`didyouknow` on their row).
const live = [];
const POOL = ['show', 'topics', 'wordLevel', 'onlyChecked'];
const ownRow = (ctx) => { try { return ctx.personId && typeof ctx.makePersonState === 'function' ? ctx.makePersonState(ctx.personId, DYK_TYPE) || null : null; } catch { return null; } };
/** Keep what was chosen on a panel as the person's pool. `first`: only when they have none yet. */
async function keepPool(ctx, settings, { first = false } = {}) {
  const row = ownRow(ctx);
  if (!row) return;
  try {
    await row.load?.();
    const c = dykConfig(settings || {});
    if (!first || !POOL.some((k) => row.get?.()?.[k] !== undefined)) { row.set?.({ ...Object.fromEntries(POOL.map((k) => [k, c[k]])), levelSaid: true }); await row.flush?.(); }
  } catch (err) { console.error('didyouknow: pool', err); } finally { row.destroy?.(); }
}
/**
 * A card for a game: { ready, next, say, current, starButton, star, lessButton, less, destroy }, drawn in `mount`. `starButton()` is the star for the card that is up
 * (stars.js `button`: key, label, title, on), or null, and `star()` presses it: the game shows it among its own buttons. `lessButton()` and `less()` are the same for "Not for me". It never moves on by itself, and shows no verse of the
 * day (there is one a day, not a next one). `next` after `ready` is one they have not been shown.
 * Its words are at the person's own level, from their card (Mike, 2026-12-26: "you pick it on your user"), not at the game's.
 * `near`, `pool`, `head` (the card's heading): as mountDidYouKnow's (between_rounds.js). With a `pool` their own choice of kinds and topics is not asked.
 * `start`: the game's own watchPersonStart, when it has one: already read, so the first card is not a basic word for a moment.
 */
export function mountNextFact(mount, ctx, { say, wordsAllowed, start = null, near = null, pool = null, head = '', getIndex = sharedResearch } = {}) {
  const panel = live.filter((p) => dykConfig(p.state.get?.()).show !== 'verse').at(-1);
  const row = panel ? null : ownRow(ctx);
  let mine = {};
  const theirsShown = panel?.shown() || null;
  const shown = theirsShown || createShown(ctx, DYK_TYPE);
  const stars = createStars(ctx);       // for more like the ones they starred; the star's button is the game's to show (`starButton`)
  const from = panel?.state || row || { get: () => mine, set: (p) => { mine = { ...mine, ...p }; } };
  const state = { set: (p) => from.set?.(p), get: () => {
    const s = { ...(from.get?.() || {}) };
    // Before 2026-12-26 "All levels" was the default and was kept with any other choice, so on their row it says nothing.
    if (row && s.wordLevel === 'all' && !s.levelSaid) s.wordLevel = 'auto';
    return { ...s, everyMs: 0, readAloud: false, showAsk: false, ...(pool || s.show === 'verse' ? { show: 'all' } : {}), ...(pool ? { sameOrder: false } : {}) };
  } };
  let card = null, dead = false;
  const theirs = start || watchPersonStart(ctx, { onChange: () => card?.refresh() });
  const ready = Promise.resolve(row?.load?.()).catch(() => null).then(async () => {
    if (dead) return;
    const walked = dykConfig(state.get()).sameOrder;
    card = mountDidYouKnow(mount, { getIndex, state, say, shown, stars, showStar: false, instanceId: panel ? panel.id : 'own', wordsAllowed, near, pool, head, maps: 'room', within: ctx.mount, start: () => theirs.word() });
    if (panel) card.setExtra(panel.extra());
    await card.ready;
    if (!dead && walked) card.next();       // the one showing, or shown last time, has been seen; a shuffled card is a new one already
  });
  return { ready, next: () => card?.next(), say: () => card?.say(), current: () => card?.current() || null,
    starButton: () => card?.starButton() || null, star: () => card?.star(), lessButton: () => card?.lessButton() || null, less: () => card?.less(),
    destroy() { dead = true; if (!start) theirs.destroy(); card?.destroy(); stars.destroy(); if (!theirsShown) shown.destroy(); Promise.resolve(row?.flush?.()).catch(() => null).then(() => row?.destroy?.()); } };
}

registerModule(
  { type: DYK_TYPE, title: 'Did you know', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'A fact, a quote, a word, or a proverb, one at a time, each checked against a source. Show only one of them if you like.',
    ports: DYK_PORTS, settings: DYK_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let panel = null;
    // (note GN) The screen's "Words the games may use" row: a fact or quote marked `content` is held back as a word is.
    const words = createWordLevel({ makeState: ctx.makeState, who: ctx });
    let offWords = () => {};
    let offAsk = () => {};
    let facts = null;
    let ports = null;
    let theirs = null;     // the person's starting level for games
    let asked = null;      // the reviews of the asked-for packs only (pack_reviews.js `only`)
    const canAsk = () => typeof ctx.askMore === 'function' && dykConfig(state.get?.() || {}).showAsk;
    const own = createPanelButtons(ctx, {
      items: () => (panel ? [...panel.buttons(), ...(canAsk() ? [{ key: 'ask', label: ASK_LABEL, title: 'ask for a book, a topic or a lesson' }] : [])] : []),
      press: (key) => {
        if (key === 'ask') ctx.askMore({ from: DYK_TYPE });
        else if (key === 'more') panel?.more();
        else if (key === 'where') panel?.where();
        else if (key === 'star') panel?.star();
        else if (key === 'less') panel?.less();
        else if (key === 'prev') panel?.prev();
        else if (key === 'next') panel?.next();
        else if (key === 'say') panel?.say();
      },
      redraw: () => panel?.showButtons(),
    });
    const here = { state, id: ctx.instanceId, shown: () => shown, extra: () => panel?.extra?.() || [] };
    let shown = null;      // what this person has been shown (shown.js)
    let stars = null;      // what they starred (stars.js)
    return {
      ...own.impl,
      init() {
        own.set(state.get?.());
        words.load().then(() => panel?.refresh());
        let was = words.get();
        offWords = words.subscribe(() => { const now = words.get(); if (now !== was) { was = now; panel?.refresh(); } });
        facts = createFactPoints({ makeEvents: ctx.makeEvents, bus, points: () => dykConfig(state.get?.() || {}).factPoints,
          kindOf: (it) => readingKind(areasOf(it), { chosen: !!dykConfig(state.get?.() || {}).topics.trim() }) });
        shown = createShown(ctx, DYK_TYPE, { rand: typeof ctx.rand === 'function' ? ctx.rand : Math.random });
        stars = createStars(ctx);
        if (ctx.rootBus) ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: DYK_PORTS } });
        panel = mountDidYouKnow(mount, { shown, stars, hub: ctx.historyHub || historyHub(), origins: loadOrigins, facts, bar: own, onChanged: (it) => { if (it) ports?.emit('words', itemLine(it)); ports?.emit('changed', true); }, getIndex: sharedResearch, state, instanceId: ctx.instanceId,
          wordsAllowed: () => words.get(), start: () => theirs?.word() || null,
          askHtml: (c) => askButton(ctx, c),
          linksOpen: () => linksOpenHere({ isScreen: ctx.isScreen === true }),
          rand: typeof ctx.rand === 'function' ? ctx.rand : Math.random,
          say: (text) => { if (ctx.output?.say) ctx.output.say(text, { source: DYK_TYPE }); } });
        theirs = watchPersonStart(ctx, { onChange: () => panel?.refresh() });
        panel.refresh();
        offAsk = listenForAsk(mount, ctx, DYK_TYPE);
        live.push(here);
        // WHAT WAS ASKED FOR SHOWS HERE TOO, once somebody has passed it: the sentence that says why each answer is right.
        if (typeof ctx.askMore === 'function' && typeof ctx.makePackReviews === 'function') {
          try {
            asked = ctx.makePackReviews({ only: ASKED_PACK_PREFIX });
            const read = () => panel?.setExtra(factsFromAsked(asked.packs(), (q, a) => asked.status(q, a)));
            asked.subscribe(read);
          } catch (err) { console.error('didyouknow: asked-for facts', err); }
        }
        bus.subscribe(`${DYK_TYPE}/next`, () => panel?.next());
        bus.subscribe(`${DYK_TYPE}/prev`, () => panel?.prev());
        bus.subscribe(`${DYK_TYPE}/select`, () => panel?.say());
        // A settings change (not the card moving on: `pos` is left out) recomputes the list.
        const key = (s) => { const c = dykConfig(s || {}); return JSON.stringify(Object.keys(DYK_DEFAULTS).map((k) => c[k])); };
        const pool = (s) => { const c = dykConfig(s || {}); return JSON.stringify(POOL.map((k) => c[k])); };
        let last = key(state.get?.()), chosen = pool(state.get?.());
        if (chosen !== pool({})) keepPool(ctx, state.get?.(), { first: true });
        state.subscribe?.((s) => {
          own.set(s);
          const now = key(s);
          if (now !== last) { last = now; panel?.refresh(); }
          if (pool(s) !== chosen) { chosen = pool(s); keepPool(ctx, s); }
        });
      },
      onResize() {},
      onHide() { facts?.closed(); state.flush?.(); },
      destroy() {
        if (live.includes(here)) live.splice(live.indexOf(here), 1);
        try { panel?.destroy(); } catch { /* gone */ } panel = null;
        shown?.destroy(); shown = null;
        stars?.destroy(); stars = null;
        facts?.destroy(); facts = null;
        ports?.dispose(); ports = null;
        theirs?.destroy(); theirs = null;
        offAsk(); try { asked?.destroy?.(); } catch { /* gone */ } asked = null;
        try { offWords(); } catch { /* gone */ } try { words.destroy(); } catch { /* gone */ }
      },
      __probe: () => ({ size: panel?.size?.() || 0, current: panel?.current?.()?.id || null }),
    };
  },
);
