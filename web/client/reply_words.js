// reply_words.js - A PERSON'S OWN WORDS FOR THINGS TO SAY BACK (rows 2.345 and 2.899, 2026-12-29, beta).
//
// Mike, row 2.345: "save custom options for places on the trees". response_tree.js knows the kinds of message (REPLY_PLACES) and takes somebody's own words.
// This is where the words are kept, and the page they are typed on. Whatever offers replies asks here, so they are typed once.
//
// CHECKED FIRST (register.py --find reply, own words, person setting): Ask the ball keeps its own answers on each ball, and a board was about to do the
// same with twenty rows on each panel. Themes and avatars are kept on the person, and this is their way: `ctx.makePersonState`.
//
// A ROW OF ITS OWN, ARGUED. FOR the person's main row (where "Games read aloud" is): one row fewer. AGAINST, and it wins: these can be 7 KB, every page
// reads that row, and it holds who may reach them too. On its own it is also private to their login: seats.py shares a row only when it is listed there.
//   { source, agree: 'Yep | Sure thing', thanks: '...' }   flat, a key for each place, so two devices changing two places both keep theirs (state.js).
//
// KEPT HERE: `watchReplyWords` for a panel, `replyWordsPage` for a menu.
import { REPLY_PLACES, SOURCES, SOURCE_DEFAULT, SOURCE_OPTIONS } from './response_tree.js';
import { forWhoever, personOf } from './person_known.js';
import { mountChoicePicker } from './choice_picker.js';

export const REPLY_WORDS_KEY = 'reply-words';        // the person's row, and the id of its page in the menu
export const WORDS_MOST = 400;                       // letters for one kind, as on Ask the ball: about twenty short answers

/** What a row says, as `repliesTo` takes it: { source, saved: { place: text } }, every value checked. PURE. */
export function replyWordsOf(row) {
  const r = row && typeof row === 'object' ? row : {};
  return { source: SOURCES.includes(r.source) ? r.source : SOURCE_DEFAULT,
    saved: Object.fromEntries(REPLY_PLACES.filter(({ id }) => typeof r[id] === 'string' && r[id].trim()).map(({ id }) => [id, r[id].slice(0, WORDS_MOST)])) };
}

const rowFor = (ctx, who) => (who && typeof ctx?.makePersonState === 'function' ? ctx.makePersonState(who, REPLY_WORDS_KEY) : null);

/**
 * The words of whoever the screen is for, kept right when that changes. `options()` goes into `repliesTo`, or is null while they are not known yet: offering
 * the suggested ones first, to somebody who asked for only their own, would be wrong. With nobody signed in, it is the suggested ones.
 */
export function watchReplyWords(ctx, onChange = () => {}) {
  let of, now = null, dead = false;
  const tell = () => { if (!dead) { try { onChange(); } catch (err) { console.error('reply words', err); } } };
  const kept = forWhoever(ctx, {
    open(who) { of = who; return rowFor(ctx, who); },
    arrived(h) {
      const take = () => { now = replyWordsOf(h?.get?.()); tell(); };
      const off = h?.subscribe?.(take);
      take(); h?.startPolling?.();
      return off;
    },
    left() { now = null; tell(); },
  });
  return { options: () => (now && personOf(ctx) === of ? now : null), ready: () => kept.ready(), destroy() { dead = true; now = null; kept.destroy(); } };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The page in the settings menu: { title, render(el) }. One switch reaches whose words to offer, and Back. The boxes need a keyboard, on the screen or not. */
export function replyWordsPage({ ctx, onClose = () => {} }) {
  return {
    title: 'Things to say back',
    render(el) {
      el.innerHTML = `<p class="st-hint" style="display:block;margin:0 0 10px">When somebody writes to you, Messages and a communication board can offer things to say back. Choose whose words they offer.</p>
        <div data-rw-source></div><p role="status" data-rw-said style="min-height:1.4em;margin:8px 0"></p>
        <div data-rw-words><p class="st-hint" style="display:block;margin:0 0 10px">Your own words for each kind of message. Separate them with |. The first ones are offered first.</p>
        ${REPLY_PLACES.map(({ id, label }) => `<label style="display:block;margin:0 0 10px"><span style="display:block">${esc(label)}</span><input class="st-input" type="text" maxlength="${WORDS_MOST}" autocomplete="off" data-rw="${id}" style="width:100%;box-sizing:border-box" disabled></label>`).join('')}</div>`;
      const boxes = [...el.querySelectorAll('[data-rw]')], said = el.querySelector('[data-rw-said]');
      let row = null, pick = null, dead = false;
      const say = (words) => { if (!dead) said.textContent = words; };
      const drawSource = () => {
        try { pick?.destroy(); } catch { /* gone */ }
        pick = mountChoicePicker(el.querySelector('[data-rw-source]'), { title: null, key: 'replySource', value: row ? replyWordsOf(row.get()).source : null, columns: 1,
          options: row ? SOURCE_OPTIONS.map((o) => ({ ...o })) : [], cancelLabel: 'Back',
          onPick: (v) => { if (row && SOURCES.includes(v)) { save({ source: v }); drawSource(); } }, onCancel: () => onClose() });
      };
      /** Typed and not saved yet, for the row it was typed for. */
      const typed = () => Object.fromEntries(boxes.filter((b) => b.dataset.was !== undefined && b.value !== b.dataset.was).map((b) => [b.dataset.rw, b.value.trim()]));
      function save(patch) {
        const to = row;
        if (!to || !Object.keys(patch).length) return;
        for (const b of boxes) if (b.dataset.rw in patch) b.dataset.was = b.value;
        to.set(patch);
        Promise.resolve(to.flush?.()).then(() => { if (to === row) say('Saved.'); }, () => { if (to === row) say('That could not be saved just now. It is tried again when you change something.'); });
      }
      const fill = () => {
        const saved = replyWordsOf(row?.get?.()).saved;
        for (const b of boxes) {
          b.disabled = !row;
          if (b.dataset.was !== undefined && b.value !== b.dataset.was) continue;      // somebody is typing in it
          b.value = b.dataset.was = saved[b.dataset.rw] || '';
        }
      };
      const change = (e) => { if (e.target.closest?.('[data-rw]')) save(typed()); };
      el.addEventListener('change', change);
      say('Looking…'); drawSource();
      const kept = forWhoever(ctx, {
        open: (who) => rowFor(ctx, who),
        arrived(h) {
          if (dead) return null;
          row = h; say(h ? '' : 'Sign in, and choose who this screen is for, to keep words of your own.');
          let source = replyWordsOf(h?.get?.()).source;
          fill(); drawSource();
          h?.startPolling?.();
          return h?.subscribe?.(() => { fill(); const s = replyWordsOf(h.get()).source; if (s !== source) { source = s; drawSource(); } });
        },
        // The screen is somebody else's now: what was typed is the first person's, and is saved for them before their words leave the page.
        left(h) {
          if (h && row === h) { const p = typed(); if (Object.keys(p).length) h.set(p); }
          row = null;
          for (const b of boxes) { b.value = ''; b.disabled = true; delete b.dataset.was; }
          say('Looking…'); drawSource();
        },
      });
      return { next: () => pick?.next(), prev: () => pick?.prev(), select: () => pick?.select(), back: () => (pick ? pick.back() : false), ready: () => kept.ready(),
        destroy() { if (dead) return; save(typed()); dead = true; el.removeEventListener('change', change); kept.destroy(); try { pick?.destroy(); } catch { /* gone */ } } };
    },
  };
}
