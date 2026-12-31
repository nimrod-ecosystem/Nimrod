// modules/news.js — NEWS: headlines on what you pick, without what you don't, each with who published it and a link to it (row 2.920).
//
// Mike, 2026-12-31: "some sort of news module ... where you could even like pick certain things ... you could say like, okay, I want
// these topics and not those topics."
//
// Looked first: nothing here showed news or read a feed. Made of what is: Did you know's look, buttons and topics (a person who chose
// topics there starts with the same ones here), the "This is a kid" row (word_filter.js), the rule for when a link may open on a screen
// (page_links.js) and the code to scan (qr.js). The stories come from web/server/news_feeds.py, which says whose they are, what each
// source allows, and why Reddit is not one of them.
//
// WANTED, NOT WANTED, OR NEITHER. Each topic is one of the three, by pressing it. Nothing wanted is everything, less what is not wanted:
// somebody who only knows what they are tired of has one press to make. A story in two topics is out when either is not wanted: "not
// politics" that lets through a story on politics and business is not what was asked for.
// BANDS are apart from anything else followed, because a band has records, and a record coming out is the news most wanted of it.
// ONE AT A TIME BY DEFAULT, AND TURNING. AGAINST: a list is how news is read at a desk. FOR, and it wins: across a room only the top of a
// list is ever seen. "A list" is one row away.
// THE ORDER IS A TURN EACH: one from each topic and each name, newest first, round and round. By date alone one source that publishes sixty
// a day is the whole panel.
//
// KIDS. With "This is a kid" on (or the screen's own children's setting), only space, animals and dinosaurs, from three feeds that were looked
// at; no names, since an open search of the world's news cannot be vouched for; and no headline with a word that setting holds back.
// NO PICTURES: a news picture is mostly somebody else's than the paper's, and none of these sources gives them with its feed's terms.

import { registerModule } from '../module.js';
import { arrive } from '../page_motion.js';
import { createPorts } from '../ports.js';
import { authHeaders } from '../auth.js';
import { isoWords } from '../date_words.js';
import { createWordLevel, heldBack, DEFAULT_WORD_LEVEL } from '../word_filter.js';
import { createPanelButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { linksOpenHere, openPageTab, themeQrColours } from '../page_links.js';
import { qrSVG } from '../qr.js';
import { whenPersonKnown } from '../person_known.js';

export const NEWS_TYPE = 'news';
export const NEWS_URL = '/api/news';
export const NEWS_PORTS = [
  { id: 'changed', direction: 'out', class: 'event', type: 'signal', label: 'Another story is showing' },
  { id: 'words', direction: 'out', class: 'continuous', type: 'text', label: 'Its headline' },
];

// The same keys, in the same order, as news_feeds.py TOPICS. `like`: Did you know's topics and tags that mean it.
export const NEWS_TOPICS = Object.freeze([
  { key: 'world', label: 'Around the world', like: ['geography', 'countries', 'places'] },
  { key: 'politics', label: 'Politics', like: ['government'] },
  { key: 'business', label: 'Business and money', like: ['money', 'economics'] },
  { key: 'science', label: 'Science', like: ['physics', 'chemistry', 'biology'] },
  { key: 'space', label: 'Space', like: ['astronomy', 'planets'], kids: true },
  { key: 'animals', label: 'Animals', like: ['birds', 'dogs', 'cats'], kids: true },
  { key: 'dinosaurs', label: 'Dinosaurs and ancient times', like: ['history', 'fossils', 'archaeology'], kids: true },
  { key: 'health', label: 'Health', like: ['human body', 'medicine'] },
  { key: 'mind', label: 'Mind and brain', like: ['psychology'] },
  { key: 'technology', label: 'Technology', like: ['inventions', 'computers'] },
  { key: 'environment', label: 'Nature and climate', like: ['nature', 'plants', 'weather'] },
  { key: 'education', label: 'Schools and learning', like: ['learning'] },
  { key: 'arts', label: 'Arts and books', like: ['art', 'books', 'language', 'words'] },
  { key: 'music', label: 'Music', like: ['bands', 'songs'] },
  { key: 'film', label: 'Film and TV', like: ['film-and-tv', 'film and tv', 'movies', 'tv'] },
  { key: 'sports', label: 'Sports', like: ['sport', 'games'] },
  { key: 'food', label: 'Food', like: ['cooking'] },
  { key: 'odd', label: 'Strange but true', like: ['strange', 'funny'] },
  { key: 'investigations', label: 'Investigations', like: [] },
].map((t) => Object.freeze(t)));
const LABEL = Object.fromEntries(NEWS_TOPICS.map((t) => [t.key, t.label]));

export const NEWS_LOOKS = Object.freeze(['one', 'list']);
// Did you know's steps, and its reasons: a headline is read in a few seconds, and nothing faster than can be read.
export const NEWS_EVERY = Object.freeze([0, 15000, 30000, 60000, 120000, 300000]);
export const NEWS_NAMES_MAX = 12;      // = news_feeds.py NAMES_MAX (the suite checks)
export const NEWS_DEFAULTS = Object.freeze({ topics: '', notTopics: '', bands: '', follow: '', notWords: '', look: 'one', everyMs: 30000, readAloud: false });
export const NEWS_CREDITS = 'Headlines from ScienceDaily, Global Voices, NASA, The Conversation, KFF Health News, ProPublica, and EFF. Names are found with the '
  + 'GDELT Project (gdeltproject.org), and records with MusicBrainz.';

const KEYS = NEWS_TOPICS.map((t) => t.key).join(', ');
export const NEWS_SETTINGS = [
  { key: 'topics', label: 'Topics I want', kind: 'text', default: '', level: 'essential', maxLength: 300, placeholder: 'space, music',
    note: `Easier from Topics, on the panel. Empty: all of them. They are: ${KEYS}.` },
  { key: 'notTopics', label: 'Topics I don’t want', kind: 'text', default: '', level: 'essential', maxLength: 300, placeholder: 'politics',
    note: 'A story that is also in one of these is left out.' },
  { key: 'bands', label: 'Bands and singers to follow', kind: 'text', default: '', level: 'essential', maxLength: 400, placeholder: 'one, another',
    note: `Separated by commas, up to ${NEWS_NAMES_MAX}. Not proven yet: the places that look names up may turn us away. Headlines with their name, and their new records. The name is looked up at GDELT and MusicBrainz; nothing about you is sent.` },
  { key: 'follow', label: 'Anything else to follow', kind: 'text', default: '', level: 'standard', maxLength: 400, placeholder: 'a team, a town, a person',
    note: 'Separated by commas. Headlines that say it, looked up the same way.' },
  { key: 'notWords', label: 'Leave out stories that say', kind: 'text', default: '', level: 'standard', maxLength: 300, placeholder: 'election, lawsuit',
    note: 'Words or names, separated by commas.' },
  { key: 'look', label: 'Show', kind: 'choice', default: 'one', level: 'standard', options: [{ value: 'one', label: 'One story at a time' }, { value: 'list', label: 'A list' }] },
  { key: 'everyMs', label: 'A new one every', kind: 'choice', default: 30000, level: 'standard',
    options: NEWS_EVERY.map((ms) => ({ value: ms, label: ms === 0 ? 'Only when Next is pressed' : ms < 60000 ? `${ms / 1000} seconds` : ms === 60000 ? '1 minute' : `${ms / 60000} minutes` })),
    note: 'When it shows one story at a time.' },
  { key: 'readAloud', label: 'Read each one aloud', default: false, level: 'standard', onLabel: 'Yes', offLabel: 'No, only on Read it', note: NEWS_CREDITS },
  PANEL_BUTTONS_FIELD,
];

const parts = (s) => { const seen = new Set(); return String(s || '').split(',').map((t) => t.replace(/\s+/g, ' ').trim())
  .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())); };
const isTopic = (k) => k in LABEL;
/** What somebody typed as a topic: its key, its name here, or a word that means it. Null for anything else. PURE. */
export function topicOf(word) {
  const w = String(word || '').trim().toLowerCase();
  return NEWS_TOPICS.find((t) => t.key === w || t.label.toLowerCase() === w || t.like.includes(w))?.key || null;
}
const topicsOf = (s) => [...new Set(parts(s).map(topicOf).filter(Boolean))];

/** The settings in force, every value checked, the lists as lists. PURE. */
export function newsConfig(s = {}) {
  const c = { ...NEWS_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  const no = topicsOf(c.notTopics), every = Number(c.everyMs);
  const bands = parts(c.bands).slice(0, NEWS_NAMES_MAX);
  return { yes: topicsOf(c.topics).filter((t) => !no.includes(t)), no, bands, picked: c.picked === true,
    follow: parts(c.follow).filter((f) => !bands.some((b) => b.toLowerCase() === f.toLowerCase())).slice(0, NEWS_NAMES_MAX),
    notWords: parts(c.notWords), look: NEWS_LOOKS.includes(c.look) ? c.look : 'one',
    everyMs: NEWS_EVERY.includes(every) ? every : NEWS_DEFAULTS.everyMs, readAloud: c.readAloud === true };
}

// `picked`: a press on the topics page. Without it, putting the last one back to neither would bring Did you know's topics back.
const hasPicked = (c) => c.picked || c.yes.length > 0 || c.no.length > 0;
/** What is asked of the server. `level`: the words this screen may use; `start`: topics from Did you know, while none are picked here. PURE. */
export function newsAsk(cfg, level = DEFAULT_WORD_LEVEL, start = []) {
  const kids = level === 'children';
  const yes = hasPicked(cfg) ? cfg.yes : start.filter(isTopic);
  return { topics: yes, not_topics: cfg.no, bands: kids ? [] : cfg.bands, follow: kids ? [] : cfg.follow, kids };
}

const flat = (s) => ` ${String(s || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** May this story show here? The words somebody will not have, the topics they will not, and what the level holds back. PURE. */
export function storyAllowed(story, cfg, level = DEFAULT_WORD_LEVEL) {
  const kids = level === 'children';
  if (kids && (story.name || !(story.topics || []).some((t) => NEWS_TOPICS.find((x) => x.key === t)?.kids))) return false;
  if ((story.topics || []).some((t) => cfg.no.includes(t))) return false;
  const text = flat(`${story.title} ${story.summary || ''}`);
  if (cfg.notWords.some((w) => flat(w).trim() && text.includes(flat(w)))) return false;
  return !text.trim().split(' ').some((w) => heldBack(w, level));
}

/** A turn each: one from every topic and name, newest first, round and round (above). PURE. */
export function takeTurns(stories, wanted = []) {
  const lines = new Map();
  for (const s of [...stories].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))) {
    const k = s.name ? `name:${s.name.toLowerCase()}` : (s.topics || []).find((t) => wanted.includes(t)) || (s.topics || [])[0] || '';
    if (!lines.has(k)) lines.set(k, []);
    lines.get(k).push(s);
  }
  const out = [], all = [...lines.values()];
  for (let i = 0; all.some((l) => i < l.length); i++) for (const l of all) if (i < l.length) out.push(l[i]);
  return out;
}

const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** "Today", "Yesterday" or the day. A record's is the day it comes out, the same everywhere. PURE. */
export function whenWords(story, now = new Date()) {
  if (story.release) return `${story.ahead ? 'Comes out' : 'Came out'} ${isoWords(String(story.at).slice(0, 10))}`;
  const day = dayOf(new Date(story.at));
  if (day === dayOf(now)) return 'Today';
  return day === dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)) ? 'Yesterday' : isoWords(day);
}
/** What it is about, over the headline. PURE. */
export const headOf = (story) => (story.name ? (story.release ? `${story.ahead ? 'A new' : 'New'} ${story.release}` : story.name)
  : (story.topics || []).map((t) => LABEL[t]).filter(Boolean)[0] || 'News');
/** Who published it, who wrote it, and what found it. PURE. */
export function sourceOf(story) {
  if (story.via === 'musicbrainz') return 'From MusicBrainz';
  return `${story.source}${story.by ? `, by ${story.by}` : ''}${story.via === 'gdelt' ? ', found with the GDELT Project' : ''}`;
}
export const sayWords = (s) => [s.title, `${whenWords(s)}, from ${s.source}`, s.summary].filter(Boolean).map((t) => String(t).replace(/[.\s]+$/, '')).join('. ') + '.';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : '');

// Every half hour: the server reads each feed once an hour, so a new story is at most that much older. After one that failed, sooner.
export const REFRESH_MS = 30 * 60 * 1000, RETRY_MS = 5 * 60 * 1000;

/** The panel, apart from the module runtime (the suite drives this). `ask(body)` resolves to the server's answer. */
export function mountNews(mount, { ask, state, say = () => {}, level = () => DEFAULT_WORD_LEVEL, start = () => [], linksOpen = async () => false,
  openTab = openPageTab, colours = () => themeQrColours(mount), bar = null, onChanged = () => {}, now = () => new Date(), setTimer = setTimeout, clearTimer = clearTimeout }) {
  let all = [], mark = '', list = [], names = [], asked = null, failed = false, loaded = false;
  let at = null;                       // the address of the story that is up
  let page = 'news';                   // 'news' | 'topics'
  let coded = null;                    // the story whose code to scan is up
  let opens = false, torn = false, seq = 0, turn = null, again = null, typed = '';
  const cfg = () => newsConfig(state.get?.() || {});
  const index = () => Math.max(0, list.findIndex((s) => s.url === at));
  const current = () => list[index()] || null;
  const kid = () => level() === 'children';

  function relist() {
    const c = cfg(), l = level(), before = index();
    list = takeTurns(all.filter((s) => safeUrl(s.url) && storyAllowed(s, c, l)), newsAsk(c, l, start()).topics);
    // The story that is up stays up while it still may; else whatever is now in its place.
    if (!list.some((s) => s.url === at)) at = list[Math.min(before, list.length - 1)]?.url || null;
    if (coded && coded !== at) coded = null;
  }
  async function load() {
    const body = newsAsk(cfg(), level(), start()), mine = ++seq, said1 = JSON.stringify(body), same = said1 === asked;
    asked = said1;
    if (again != null) clearTimer(again);
    again = null;
    let wait = REFRESH_MS;
    try {
      // The mark of what is here: when nothing changed, the stories are not sent again.
      const got = await ask(same && mark ? { ...body, have: mark } : body);
      if (torn || mine !== seq) return;
      if (Array.isArray(got?.stories)) all = got.stories; else if (!got?.mark || got.mark !== mark) all = [];
      mark = String(got?.mark || '');
      names = Array.isArray(got?.names) ? got.names : [];
      failed = false;
      if (Number(got?.ask_again_s) > 0) wait = Number(got.ask_again_s) * 1000;
    } catch (err) {
      if (torn || mine !== seq) return;
      console.warn('news:', err?.message || err);
      failed = true;                  // what is up stays up
      wait = RETRY_MS;
    }
    loaded = true;
    const was = at;
    relist();
    // Somebody choosing topics is not interrupted by the news coming in.
    if (page === 'news') render(); else namesNow();
    if (at !== was) onChanged(current());
    arm();
    again = setTimer(() => { again = null; load(); }, wait);
  }
  function arm() {
    if (turn != null) clearTimer(turn);
    turn = null;
    const c = cfg();
    if (torn || c.look !== 'one' || !c.everyMs || page !== 'news' || coded || list.length < 2) return;
    turn = setTimer(() => { turn = null; move(1); }, c.everyMs);
  }

  const nameLine = () => {
    const busy = names.filter((n) => n.news === 'busy' || n.music === 'busy'), waiting = names.filter((n) => [n.news, n.music].includes('waiting'));
    if (busy.length) return 'The place that finds stories by name is turning us away for now. It is tried again by itself.';
    return waiting.length ? `Looking for ${waiting.map((n) => n.name).join(', ')}…` : '';
  };
  function emptyWords() {
    if (!loaded) return 'Finding the news…';
    if (failed) return 'The news did not load. It is tried again in a few minutes.';
    const c = cfg();
    if (nameLine() && !all.length) return nameLine();
    if (all.length) return kid() ? 'Nothing for kids to show just now.' : 'Every story just now has something you left out. Topics, on the bar, changes that.';
    return c.yes.length || c.no.length ? 'No new stories on these topics just now. Topics, on the bar, changes them.' : 'No news to show just now.';
  }
  const linkHtml = (s, words) => (opens ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer" data-news-link>${words}</a>` : words);
  function codeHtml(s) {
    const c = colours();
    let svg = '';
    try { svg = c ? qrSVG(s.url, { dark: c.dark, light: c.light, title: 'Scan to read this story' }) : ''; } catch (err) { console.error('news: code', err); }
    return `<div class="nw-code" data-news-code>${svg ? `<div class="nw-qr">${svg}</div>` : ''}<p class="dyk-when">${svg ? 'Point a phone’s camera at this to read it, or go to' : 'To read it, go to'} <span class="nw-url">${esc(s.url)}</span></p></div>`;
  }
  const oneHtml = (s) => `<p class="dyk-head">${esc(headOf(s))}</p><p class="dyk-text" data-news-title>${linkHtml(s, esc(s.title))}</p>`
    + (coded === s.url ? codeHtml(s) : s.summary ? `<p class="nw-summary" data-news-summary>${esc(s.summary)}</p>` : '')
    + `<p class="dyk-source" data-news-source>${esc(whenWords(s, now()))}. ${esc(sourceOf(s))}</p>`;
  const listHtml = () => `<ol class="nw-list">${list.map((s) => `<li${s.url === at ? ' class="is-on" aria-current="true"' : ''} data-news-row="${esc(s.url)}">
      <p class="dyk-head">${esc(headOf(s))}</p><p class="nw-row">${linkHtml(s, esc(s.title))}</p>${coded === s.url ? codeHtml(s) : s.summary ? `<p class="nw-summary">${esc(s.summary)}</p>` : ''}<p class="dyk-source">${esc(whenWords(s, now()))}. ${esc(sourceOf(s))}</p></li>`).join('')}</ol>`;

  function buttons() {
    if (page === 'topics') return [{ key: 'done', label: 'Back to the news', title: 'the news, on what is picked' }];
    const s = current(), one = list.length < 2;
    return [
      { key: 'prev', label: 'Previous story', title: 'the one before this', off: one, does: 'prev' },
      { key: 'say', label: 'Read it', title: 'read it aloud', off: !s },
      { key: 'open', label: opens ? 'Open it' : coded ? 'Hide the code' : 'Code to scan', title: opens ? 'the whole story, in a new tab' : 'read the whole story on a phone', off: !s },
      { key: 'topics', label: 'Topics', title: 'pick what you want, and what you don’t' },
      { key: 'next', label: 'Next story', title: 'the one after this', off: one, does: 'next' },
    ];
  }
  const barHtml = () => `<div class="dyk-bar nw-bar"${bar && !bar.here() ? ' hidden' : ''}>${buttons().map((b) => `<button type="button" data-news-act="${b.key}"${b.off ? ' disabled' : ''}>${esc(b.label.replace(/ story$/, ''))}</button>`).join('')}</div>`;

  // ---- the topics page
  const topicState = (k, c) => (c.no.includes(k) ? 'no' : (hasPicked(c) ? c.yes : start()).includes(k) ? 'yes' : '');
  const WORDS = { yes: 'I want this', no: 'Not this', '': '' };
  const MARK = { yes: '✓', no: '✕', '': '' };
  const topicShown = () => NEWS_TOPICS.filter((t) => !kid() || t.kids);
  function topicsHtml() {
    const c = cfg();
    const chip = (which) => c[which].map((n) => `<button type="button" class="nw-topic" data-news-drop="${which}" data-name="${esc(n)}" aria-label="Stop following ${esc(n)}"><b aria-hidden="true">✕</b> ${esc(n)}</button>`).join('');
    return `<div class="nw-page" data-news-page>
      <p class="dyk-head">Press a topic for “I want this”. Press it again for “Not this”, and once more for neither. With none picked, you get all the others.</p>
      <div class="nw-topics">${topicShown().map((t) => { const s = topicState(t.key, c);
        return `<button type="button" class="nw-topic" data-news-topic="${t.key}" data-is="${s}" aria-label="${esc(t.label)}${s ? `: ${WORDS[s]}` : ''}"><b aria-hidden="true">${MARK[s]}</b> ${esc(t.label)}</button>`; }).join('')}</div>
      ${kid() ? '' : `<p class="dyk-head">Bands and singers you follow</p>
      <div class="nw-topics">${chip('bands')}</div>
      ${c.follow.length ? `<p class="dyk-head">Anything else you follow</p><div class="nw-topics">${chip('follow')}</div>` : ''}
      <form class="nw-add" data-news-add><input type="text" data-news-name="" maxlength="60" aria-label="A name to follow" placeholder="A name" value="${esc(typed)}">
        <button type="submit" data-news-to="bands">Follow a band</button><button type="submit" data-news-to="follow">Follow something else</button></form>
      <p class="dyk-when" data-news-names role="status">${esc(nameLine())}</p>`}
      <p class="dyk-source">${esc(NEWS_CREDITS)}</p></div>`;
  }
  function namesNow() { const el = mount.querySelector('[data-news-names]'); if (el) el.textContent = nameLine(); }

  function render() {
    if (torn) return;
    const s = current(), c = cfg();
    // The place in the list, and what has the focus, live through a drawing.
    const was = mount.querySelector('.nw-list, .nw-page')?.parentElement?.scrollTop || 0;
    const f = mount.contains(mount.ownerDocument.activeElement) ? mount.ownerDocument.activeElement : null;
    const key = f && ['data-news-act', 'data-news-topic', 'data-news-to', 'data-news-name'].map((a) => f.hasAttribute(a) && `[${a}="${f.getAttribute(a)}"]`).find(Boolean);
    const body = page === 'topics' ? topicsHtml() : !s ? `<p class="dyk-empty" data-news-empty>${esc(emptyWords())}</p>` : c.look === 'list' ? listHtml() : oneHtml(s);
    const note = page === 'news' && s && nameLine() ? `<p class="dyk-when" data-news-names role="status">${esc(nameLine())}</p>` : '';
    mount.innerHTML = `<div class="dyk nw" data-news data-look="${page === 'topics' ? 'topics' : c.look}">
      <div class="dyk-card"${page === 'news' && c.look === 'one' ? ' aria-live="polite"' : ''} data-news-card>${body}${note}</div>${barHtml()}</div>`;
    const card = mount.querySelector('[data-news-card]');
    if (was) card.scrollTop = was;
    if (key) mount.querySelector(key)?.focus?.({ preventScroll: true });
    bar?.changed();
  }
  const reveal = () => mount.querySelector('.nw-list .is-on')?.scrollIntoView?.({ block: 'nearest' });

  function goTo(url, { quiet = false } = {}) {
    at = url; coded = null;
    render();
    if (cfg().look === 'list') reveal(); else arrive(mount.querySelector('[data-news-card]'), 'textIn');
    onChanged(current());
    if (!quiet && cfg().readAloud) sayNow();
    arm();
  }
  /** On the topics page a switch's next and back go through what can be pressed there. */
  function step(d) {
    const can = [...mount.querySelectorAll('.nw button:not([disabled])')].filter((b) => b.offsetParent !== null);
    if (can.length) { const i = can.indexOf(mount.ownerDocument.activeElement); const to = can[i < 0 ? (d > 0 ? 0 : can.length - 1) : (i + d + can.length) % can.length]; to.focus(); to.scrollIntoView?.({ block: 'nearest' }); }
  }
  function move(d) {
    if (page === 'topics') { step(d); return; }
    if (list.length) goTo(list[(index() + d + list.length) % list.length].url);
  }
  function sayNow() { const s = current(); if (s) { try { say(sayWords(s)); } catch (err) { console.error('news: say', err); } } }
  function openIt() {
    const s = current();
    if (!s) return;
    if (opens) { openTab(safeUrl(s.url)); return; }
    coded = coded === s.url ? null : s.url;
    render(); arm();
    if (coded) mount.querySelector('[data-news-code]')?.scrollIntoView?.({ block: 'nearest' });
  }
  function show(which) {
    page = which; coded = null;
    render();
    const card = mount.querySelector('[data-news-card]');
    if (card) card.scrollTop = 0;
    if (which === 'topics') mount.querySelector('[data-news-topic]')?.focus?.({ preventScroll: true }); else { onChanged(current()); reveal(); }
    arm();
  }
  function cycle(k) {
    const c = cfg(), is = topicState(k, c);
    // The first press here keeps what came from Did you know, so it is one topic that changes and not all of them.
    const yes = (hasPicked(c) ? c.yes : start()).filter((t) => t !== k), no = c.no.filter((t) => t !== k);
    if (is === '') yes.push(k); else if (is === 'yes') no.push(k);
    state.set?.({ topics: yes.join(', '), notTopics: no.join(', '), picked: true });
    changed();
  }
  function follow(name, which) {
    const n = String(name || '').replace(/[,\s]+/g, ' ').trim();
    if (!n) return;
    const c = cfg();
    typed = '';
    if (![...c.bands, ...c.follow].some((x) => x.toLowerCase() === n.toLowerCase())) {
      if (c[which].length >= NEWS_NAMES_MAX) { render(); const el = mount.querySelector('[data-news-names]'); if (el) el.textContent = `That is ${NEWS_NAMES_MAX}, as many as it can follow. Press one to stop following it.`; return; }
      state.set?.({ [which]: [...c[which], n].join(', ') });
    }
    changed();
  }
  /** The settings, the level or the person's own topics changed. */
  function changed() {
    if (torn) return;
    relist(); render(); arm();
    if (JSON.stringify(newsAsk(cfg(), level(), start())) !== asked) return load();
    return undefined;
  }
  function press(act) {
    if (act === 'next') move(1); else if (act === 'prev') move(-1); else if (act === 'say') sayNow(); else if (act === 'open') openIt();
    else if (act === 'topics') show('topics'); else if (act === 'done') show('news');
  }
  const onClick = (e) => {
    const b = e.target?.closest?.('[data-news-act],[data-news-topic],[data-news-drop]');
    if (b && !b.disabled) {
      if (b.hasAttribute('data-news-act')) press(b.getAttribute('data-news-act'));
      else if (b.hasAttribute('data-news-topic')) cycle(b.getAttribute('data-news-topic'));
      else { const w = b.getAttribute('data-news-drop'); state.set?.({ [w]: cfg()[w].filter((n) => n !== b.getAttribute('data-name')).join(', ') }); changed(); }
      return;
    }
    const row = e.target?.closest?.('[data-news-row]');
    if (row && !e.target.closest('a') && row.getAttribute('data-news-row') !== at) goTo(row.getAttribute('data-news-row'));
  };
  const onSubmit = (e) => { if (!e.target?.matches?.('[data-news-add]')) return; e.preventDefault(); follow(e.target.querySelector('input').value, e.submitter?.getAttribute('data-news-to') === 'follow' ? 'follow' : 'bands'); mount.querySelector('[data-news-add] input')?.focus?.(); };
  const onInput = (e) => { if (e.target?.closest?.('[data-news-add]')) typed = e.target.value; };
  mount.addEventListener('click', onClick); mount.addEventListener('submit', onSubmit); mount.addEventListener('input', onInput);
  render();
  Promise.resolve().then(linksOpen).then((v) => { if (!torn && v === true) { opens = true; render(); } }).catch(() => { /* the code to scan stands */ });
  return {
    load, changed, press, buttons, current, size: () => list.length, page: () => page,
    next: () => move(1), prev: () => move(-1),
    select() { if (page === 'topics') { const el = mount.ownerDocument.activeElement; if (mount.contains(el) && el.matches('button')) el.click(); else step(1); } else sayNow(); },
    showButtons() { const el = mount.querySelector('.nw-bar'); if (el) el.hidden = !!bar && !bar.here(); },
    destroy() { torn = true; for (const t of [turn, again]) if (t != null) clearTimer(t); mount.removeEventListener('click', onClick); mount.removeEventListener('submit', onSubmit); mount.removeEventListener('input', onInput); },
  };
}

export async function askNews(body, { fetchImpl = (...a) => fetch(...a) } = {}) {
  const res = await fetchImpl(NEWS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`the site answered ${res.status}`);
  return res.json();
}

registerModule(
  { type: NEWS_TYPE, title: 'News', core: 'new', dependsOn: 'network', importance: 'optional',
    description: 'Headlines on the topics and bands you pick, without the ones you don’t. Each says who published it and links to it.',
    ports: NEWS_PORTS, settings: NEWS_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const words = createWordLevel({ makeState: ctx.makeState, who: ctx });
    let panel = null, ports = null, offWords = () => {}, theirs = [], dead = false;
    const own = createPanelButtons(ctx, { items: () => panel?.buttons() || [], press: (key) => panel?.press(key), redraw: () => panel?.showButtons() });
    // WHAT THEY PICKED IN DID YOU KNOW (their own row, as mountNextFact reads it): where they start here, until they pick here.
    async function fromDidYouKnow() {
      await whenPersonKnown(ctx);
      if (dead || !ctx.personId || typeof ctx.makePersonState !== 'function') return;
      const row = ctx.makePersonState(ctx.personId, 'didyouknow');
      try { await row?.load?.(); theirs = topicsOf(row?.get?.()?.topics); } finally { row?.destroy?.(); }
    }
    return {
      ...own.impl,
      init() {
        own.set(state.get?.());
        if (ctx.rootBus) ports = createPorts({ rootBus: ctx.rootBus, instanceId: ctx.instanceId, manifest: { ports: NEWS_PORTS } });
        panel = mountNews(mount, { state, bar: own, level: () => words.get(), start: () => theirs, ask: ctx.askNews || askNews,
          linksOpen: () => linksOpenHere({ isScreen: ctx.isScreen === true }),
          onChanged: (s) => { if (s) ports?.emit('words', s.title); ports?.emit('changed', true); },
          say: (text) => { if (ctx.output?.say) ctx.output.say(text, { source: NEWS_TYPE }); } });
        own.changed();
        // The level and their topics first: a kid's panel must not show a grown-up's headline for a moment.
        Promise.all([words.load(), fromDidYouKnow().catch((err) => console.warn('news: their topics', err))]).then(() => {
          if (dead) return;
          let was = words.get();
          offWords = words.subscribe(() => { const l = words.get(); if (l !== was) { was = l; panel?.changed(); } });
          panel.load();
        });
        bus.subscribe(`${NEWS_TYPE}/next`, () => panel?.next());
        bus.subscribe(`${NEWS_TYPE}/prev`, () => panel?.prev());
        bus.subscribe(`${NEWS_TYPE}/select`, () => panel?.select());
        const key = (s) => JSON.stringify(newsConfig(s || {}));
        let last = key(state.get?.());
        state.subscribe?.((s) => { own.set(s); if (key(s) !== last) { last = key(s); panel?.changed(); } });
      },
      onResize() {},
      onHide() { state.flush?.(); },
      destroy() { dead = true; panel?.destroy(); panel = null; ports?.dispose(); ports = null; try { offWords(); } catch { /* gone */ } try { words.destroy(); } catch { /* gone */ } },
      __probe: () => ({ size: panel?.size() || 0, page: panel?.page() || null, current: panel?.current()?.url || null }),
    };
  },
);
