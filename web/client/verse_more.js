// verse_more.js — MORE ABOUT THE VERSE OF THE DAY, a press away from it (row 2.714).
//
// Mike, 2026-12-26: "it gives the quote, but it also says like, oh, these are the dates it was estimated. These are dates of different
// translations ... links to see like this translation or that translation of it, or how they differ ... compare it to other concepts from
// other philosophies and religions ... a timeline related to that verse, and then the map related to it if the map fits in.
// Definitions of complicated or antiquated words."
//
// FIVE PARTS, ONE AT A TIME, and a part with nothing in it has no button. One at a time because a panel is often small: all of it at once
// is a long page to scroll, which a switch cannot do.
//   Dates          modules/timeline.js, given this verse's own few dates
//   Translations   the public domain ones word for word, how they differ, and a link to the ones still in copyright (never their words)
//   Same idea      something like it in another religion or philosophy, exactly where, and how the two are not the same
//   Map            world_map.js
//   Words          the meaning meant here when verse_more.json has one, else the dictionary's own card (word_meaning.js)
// Everything but the meanings is read from verse_more.json, which web/tools/verse_more.py writes; when and where a verse was written are
// on the verse itself. The timeline, the map and the dictionary load when their part is opened.
//
// A COMPARISON NOBODY HAS CHECKED SHOWS ONLY with "Only checked facts and quotes" off, as a fact does, and says so.

import { cleanWhen, cleanPlace, placeWords, whenKnownWords, readPack, buildIndex, RESEARCH_SCHEMA, NEVER_SHOWN } from './research_index.js';
import { creditWords } from './definition_credit.js';
import { esc } from './esc.js';
import { toPlace } from './to_place.js';

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const web = (v) => (/^https:\/\//i.test(str(v)) ? str(v) : '');

export const MORE_LABELS = Object.freeze({ dates: 'Dates', versions: 'Translations', echoes: 'Same idea', map: 'Map', words: 'Words' });

let loading = null;
/** verse_more.json, once a page. A failed read is tried again at the next press. */
export function loadVerseMore(fetchImpl = (...a) => globalThis.fetch(...a)) {
  loading ||= fetchImpl(new URL('./verse_more.json', import.meta.url).href)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .catch((err) => { loading = null; throw err; });
  return loading;
}

/** What the file says about one verse, each part checked and what may not be shown left out. PURE. */
export function moreOf(file, item, { onlyChecked = true } = {}) {
  const m = (file?.translation === item?.translation && file?.verses?.[item?.reference]) || {};
  return {
    differ: str(m.differ), compare: web(m.compare),
    versions: list(m.versions).filter((v) => str(v.translation) && str(v.text))
      .map((v) => ({ translation: str(v.translation), text: str(v.text), year: str(v.year), dated: str(v.dated), url: web(v.url), source: web(v.source) })),
    words: list(m.words).filter((w) => str(w.word)).map((w) => ({ word: str(w.word), means: str(w.means) })),
    echoes: list(m.echoes).filter((e) => str(e.work) && (str(e.words) || str(e.says)) && !NEVER_SHOWN.includes(e.status) && (e.status === 'verified' || !onlyChecked))
      .map((e) => ({ from: str(e.from), who: str(e.who), work: str(e.work), words: str(e.words), says: str(e.says), by: str(e.by), but: str(e.but),
        url: web(e.url), when: cleanWhen(e.when), place: cleanPlace(e.place), checked: e.status === 'verified' })),
  };
}

const host = (url) => { try { return new URL(url).hostname.replace(/^(www|en)\./, ''); } catch { return ''; } };
const whoWork = (e) => (e.who ? `${e.who}, ${e.work}` : e.work);

/** This verse's dates as the timeline takes them: an index of dated facts. PURE. */
export function datesOf(item, more) {
  const dated = [];
  const add = (text, when, url) => { if (when) dated.push({ kind: 'fact', status: 'verified', id: `d${dated.length}`, text, when, sources: url ? [{ url, publisher: host(url) }] : [] }); };
  // Without a note, the date is when the thing it tells of happened (a birth), not when it was written down.
  if (item.when) add(item.when.note ? `${item.reference} was written.` : `What ${item.reference} tells of.`, item.when, item.when.source);
  for (const v of more.versions) if (/^\d{4}$/.test(v.year)) add(`${v.translation}: ${v.dated || v.year}.`, { from: v.year }, v.source);
  for (const e of more.echoes) if (e.when) add(`${whoWork(e)} (${e.from}).`, e.when, e.when.source);
  return buildIndex([readPack({ schema: RESEARCH_SCHEMA, items: dated })]);
}
/** The places to mark: the verse's own first. PURE. */
export const spotsOf = (item, more) => [...(item.place ? [{ id: 'verse', what: item.reference, ...item.place }] : []),
  ...more.echoes.flatMap((e, i) => (e.place ? [{ id: `e${i}`, what: whoWork(e), ...e.place }] : []))];

/** The parts this verse has, in order. One date is on the verse's own card already, so a line needs two. PURE. */
export function partsOf(item, more) {
  const has = { dates: datesOf(item, more).items.length > 1, versions: more.versions.length > 1, echoes: more.echoes.length > 0,
    map: spotsOf(item, more).length > 0, words: more.words.length > 0 };
  return Object.keys(MORE_LABELS).filter((k) => has[k]);
}

// A link where one may open (page_links.js `linksOpenHere`), and otherwise the address to type somewhere else.
const link = (url, words, open) => (!url ? '' : open
  ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(words)}</a>`
  : `<span class="vm-address">${esc(words)}: ${esc(url.replace(/^https:\/\/(www\.)?/, ''))}</span>`);

/** The translations. PURE. */
export function versionsHtml(more, { links = false } = {}) {
  return `${more.differ ? `<p class="vm-lead">${esc(more.differ)}</p>` : ''}`
    + more.versions.map((v) => `<div class="vm-item" data-vm-version><h3>${esc(v.translation)}</h3><blockquote>${esc(v.text)}</blockquote>
      <p class="vm-small">${esc(v.dated)}${v.dated && v.url ? '. ' : ''}${link(v.url, 'Read this Bible', links)}</p></div>`).join('')
    + (more.compare ? `<p class="vm-small" data-vm-compare>Newer translations are in copyright, so they are not copied here. ${link(more.compare, 'See them side by side', links)}</p>` : '');
}
/** The same idea elsewhere. PURE. */
export function echoesHtml(more, { links = false } = {}) {
  return `<p class="vm-lead">Something like it, from somewhere else. Being alike does not mean that one came from the other.</p>`
    + more.echoes.map((e) => `<div class="vm-item" data-vm-echo><h3>${esc(e.from)}</h3>
      ${e.words ? `<blockquote>“${esc(e.words)}”</blockquote>` : `<p>${esc(e.says)}</p>`}
      <p class="vm-small">${esc(whoWork(e))}${e.by ? `, translated by ${esc(e.by)}` : e.words ? '' : ', in our own words'}${e.when ? `. ${esc(cap(whenKnownWords(e.when)))}` : ''}</p>
      ${e.but ? `<p>${esc(e.but)}</p>` : ''}
      <p class="vm-small">${link(e.url, 'Read it there', links)}${e.checked ? '' : ' <b data-vm-unchecked>Not checked yet.</b>'}</p></div>`).join('');
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A dictionary card (word_meaning.js `lookUp`) as one line: its first meaning. PURE. */
export const firstMeaning = (card) => card?.senses?.[0]?.definition || card?.definition || '';

/**
 * The panel. `load`: verse_more.json. `linksOpen`: may a link open here (a promise). `look(word)`: the dictionary.
 * Gives back { next, prev, say, part, ready, destroy }; `next` past the last part, and `prev` before the first, call `onClose`.
 */
export function mountVerseMore(mount, { item, onlyChecked = true, load = loadVerseMore, linksOpen = () => false, say = () => {}, onClose = () => {},
  look = async (w) => (await import('./word_meaning.js')).lookUp(w), makeMap = async () => import('./world_map.js'), makeLine = async () => import('./modules/timeline.js') } = {}) {
  let more = null, parts = [], part = '', links = false, dead = false, live = null, meanings = [], turn = 0;
  mount.innerHTML = `<div class="dyk vm" data-vm><p class="vm-ref">${esc(item.reference)}</p><div class="vm-body" data-vm-body tabindex="0" role="region" aria-label="More about ${esc(item.reference)}"><p>One moment…</p></div>
    <div class="dyk-bar" data-vm-bar><button type="button" data-vm-back>Back</button></div></div>`;
  const body = mount.querySelector('[data-vm-body]'), bar = mount.querySelector('[data-vm-bar]');
  const drop = () => { try { live?.destroy?.(); } catch { /* gone */ } live = null; };
  const failed = (what) => (err) => { console.warn(`verse_more: ${what}`, err); return null; };

  async function open(id) {
    const mine = ++turn;
    const still = () => !dead && mine === turn;
    drop();
    part = id;
    for (const b of bar.querySelectorAll('[data-vm-part]')) b.setAttribute('aria-pressed', String(b.dataset.vmPart === id));
    body.className = `vm-body vm-${id}`;
    body.scrollTop = 0;
    if (id === 'versions') { body.innerHTML = versionsHtml(more, { links }); return; }
    if (id === 'echoes') { body.innerHTML = echoesHtml(more, { links }); return; }
    body.innerHTML = '<p>One moment…</p>';
    if (id === 'dates') {
      const mod = await makeLine().catch(failed('the timeline'));
      if (!still()) return;
      if (!mod) { body.innerHTML = '<p>The timeline did not load. Press Dates to try again.</p>'; return; }
      let s = { show: 'fact', source: 'research' };
      body.innerHTML = '';
      live = mod.mountTimeline(body, { getIndex: async () => datesOf(item, more), state: { get: () => s, set: (p) => { s = { ...s, ...p }; } }, say });
    } else if (id === 'map') {
      const spots = spotsOf(item, more);
      const mod = await makeMap().catch(failed('the map'));
      if (!still()) return;
      const words = spots.map((p) => `<p><b>${esc(p.what)}</b>: ${mod ? toPlace(placeWords(p), `data-vm-place="${esc(p.id)}"`) : esc(placeWords(p))}</p>`).join('');
      if (!mod) { body.innerHTML = `${words}<p>The map did not load. Press Map to try again.</p>`; return; }
      body.innerHTML = `<div class="vm-world" data-vm-world></div>
        <div class="vm-under"><div>${words}<p class="vm-small">${esc(mod.CREDIT)}</p></div>
        <div class="vm-zoom"><button type="button" data-vm-zoom="1">Zoom in</button><button type="button" data-vm-zoom="-1">Zoom out</button><button type="button" data-vm-center>Center</button></div></div>`;
      live = mod.createWorldMap(body.querySelector('[data-vm-world]'), { places: spots, at: spots[0].id, onPick: (p) => live?.show(p) });
      // Three steps in: a country and its neighbors, which says where a town is. The whole world is too far off to, and closer is all land.
      live.zoom(3);
    } else if (id === 'words') {
      const got = await Promise.all(more.words.map(async (w) => {
        if (w.means) return { ...w, credit: '' };
        const card = await Promise.resolve(look(w.word)).catch(failed(`the meaning of ${w.word}`));
        return { word: w.word, means: firstMeaning(card), credit: card ? creditWords(card) : '' };
      }));
      if (!still()) return;
      meanings = got.filter((w) => w.means);
      const credits = [...new Set(meanings.map((w) => w.credit).filter(Boolean))];
      body.innerHTML = meanings.length ? `<dl>${meanings.map((w) => `<div class="vm-item" data-vm-word><dt>${esc(w.word)}</dt><dd>${esc(w.means)}</dd></div>`).join('')}</dl>
        ${credits.map((c) => `<p class="vm-small">${esc(c)}</p>`).join('')}` : '<p>The meanings did not load. Press Words to try again.</p>';
    }
  }
  function step(d) {
    if (!more) return;
    const to = parts.indexOf(part) + d;
    if (to < 0 || to >= parts.length) onClose(); else open(parts[to]);
  }
  function sayPart() {
    if (!more) return;
    if (part === 'dates') { live?.say?.(); return; }
    if (part === 'versions') say([more.differ, ...more.versions.map((v) => `${v.translation}. ${v.text}`)].filter(Boolean).join(' '));
    else if (part === 'echoes') say(more.echoes.map((e) => `${e.from}. ${whoWork(e)}. ${e.words || e.says} ${e.but}`).join(' '));
    else if (part === 'map') say(spotsOf(item, more).map((p) => `${p.what}. ${placeWords(p)}.`).join(' '));
    else if (part === 'words') say(meanings.map((w) => `${w.word}: ${w.means}.`).join(' '));
  }
  const onClick = (e) => {
    const b = e.target?.closest?.('button,[data-vm-place]');
    if (!b || !mount.contains(b)) return;
    if (b.dataset.vmPlace) { live?.show?.(b.dataset.vmPlace); live?.center?.(); }
    else if (b.hasAttribute('data-vm-center')) live?.center?.();
    else if (b.hasAttribute('data-vm-back')) onClose();
    else if (b.hasAttribute('data-vm-say')) sayPart();
    else if (b.dataset.vmPart) open(b.dataset.vmPart);
    else if (b.dataset.vmZoom) live?.zoom?.(Number(b.dataset.vmZoom));
  };
  mount.addEventListener('click', onClick);
  const ready = Promise.all([load(), Promise.resolve().then(linksOpen).catch(() => false)]).then(async ([file, ok]) => {
    if (dead) return;
    links = ok === true;
    more = moreOf(file, item, { onlyChecked });
    parts = partsOf(item, more);
    if (!parts.length) { more = null; body.innerHTML = '<p>Nothing more to say about this one yet.</p>'; return; }
    bar.insertAdjacentHTML('beforeend', parts.map((p) => `<button type="button" data-vm-part="${p}" aria-pressed="false">${MORE_LABELS[p]}</button>`).join('')
      + '<button type="button" data-vm-say>Read it</button>');
    await open(parts[0]);
  }).catch((err) => { failed('verse_more.json')(err); if (!dead) body.innerHTML = '<p>This did not load. Press Back and try again.</p>'; });
  return { ready, next: () => step(1), prev: () => step(-1), say: sayPart, part: () => part,
    destroy() { dead = true; drop(); mount.removeEventListener('click', onClick); mount.innerHTML = ''; } };
}
