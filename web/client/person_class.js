// person_class.js — WHAT CLASS IS THIS PERSON? One way for any module to ask, one way to keep it, and the page it is picked on (row 2.890, beta).
// The classes, and why it is on the avatar's row, are in player_classes.js. A game with several players has each one's already: `avatars.get(id).playsAs`
// (avatar_display.js createAvatarCache).
//
//   const mine = watchClass(ctx, render);      // whoever the screen is for
//   mine.id()                                  // 'wizard', or '' for none, nobody, or not known yet: draw what you always drew
//   mine.pick({ wizard: {...}, bard: {...} })  // the one for their class, or null
import { AVATAR_KEY } from './avatar.js';
import { AVATAR_CHANGED_EVENT } from './avatar_display.js';
import { mountChoicePicker } from './choice_picker.js';
import { forWhoever, personOf } from './person_known.js';
import { STATS_KEY, cleanStats } from './player_stats.js';
import { CLASSES, PLAYS_AS, classIn, classOf } from './player_classes.js';

export const CLASS_PAGE = 'your-class';      // its row and page in the settings menu
const rowFor = (ctx, who) => (who && typeof ctx?.makePersonState === 'function' ? ctx.makePersonState(who, AVATAR_KEY) : null);
/** Tell every face and class on this page, as the avatar maker does, so nothing has to ask the server. */
const tellPage = (personId, row) => { try { globalThis.dispatchEvent?.(new CustomEvent(AVATAR_CHANGED_EVENT, { detail: { personId, row: { ...row } } })); } catch { /* no window */ } };

/** The class of whoever the screen is for, kept right when it, or they, change. `onChange` is called only when the answer did. */
export function watchClass(ctx, onChange = () => {}) {
  let now = '', of = null, dead = false;
  const take = (id) => { if (dead || id === now) return; now = id; try { onChange(id); } catch (err) { console.error('person class', err); } };
  const heard = (e) => { if (of && e.detail?.personId === of) take(classIn(e.detail.row)); };
  globalThis.addEventListener?.(AVATAR_CHANGED_EVENT, heard);
  const kept = forWhoever(ctx, {
    open(who) { of = who; return rowFor(ctx, who); },
    arrived(h) { const read = () => take(classIn(h?.get?.())); read(); return h?.subscribe?.(read); },
    left() { of = null; take(''); },
  });
  const id = () => (personOf(ctx) === of ? now : '');
  return { id, pick: (byClass) => (id() && Object.hasOwn(byClass, id()) ? byClass[id()] : null), ready: () => kept.ready(),
    destroy() { dead = true; globalThis.removeEventListener?.(AVATAR_CHANGED_EVENT, heard); kept.destroy(); } };
}

/** Keep a class on somebody ('' for none). Only that one key is written, so their face and clothes stay as they are. True when it was kept. */
export const keepClass = (ctx, personId, id) => keepPlays(ctx, personId, { playsAs: id });
/** The same for a class, stats (player_stats.js; null for none), or both: only what is handed over is written. */
export async function keepPlays(ctx, personId, { playsAs, stats } = {}) {
  let h = null;
  try {
    h = rowFor(ctx, personId);
    if (!h) return false;
    await h.load?.();
    h.set({ ...(playsAs === undefined ? {} : { [PLAYS_AS]: classOf(playsAs)?.id || null }), ...(stats === undefined ? {} : { [STATS_KEY]: cleanStats(stats) }) });      // null and not left out: a person's row is merged when it is written (state.js)
    await h.flush?.();
    tellPage(personId, h.get());
    return true;
  } catch (err) { console.error('person class: keep', err); return false; } finally { try { h?.destroy?.(); } catch { /* gone */ } }
}

/** What a picker offers: no class first, since that is what everybody has until they pick. */
export const classOptions = (none = { value: 'none', label: 'No class', hint: 'Play as you always have' }) =>
  [none, ...CLASSES.map((c) => ({ value: c.id, label: c.name, hint: `${c.about} Carries ${c.carries}.` }))];

/** The page in the settings menu: { title, render(el) }. */
export function classPage({ ctx, onClose = () => {} }) {
  return {
    title: 'Your class',
    render(el) {
      el.innerHTML = `<p class="st-hint" style="display:block;margin:0 0 10px">Games that know about classes start with this one. You can be something else in a game without changing it here. You do not need one.</p>
        <div data-class-pick></div><p role="status" data-class-said style="min-height:1.4em;margin:8px 0"></p>`;
      let pick = null, dead = false, ready = false;
      const say = (t) => { if (!dead) el.querySelector('[data-class-said]').textContent = t; };
      const draw = () => {
        if (dead) return;
        try { pick?.destroy(); } catch { /* gone */ }
        const who = ready ? personOf(ctx) : null;
        pick = mountChoicePicker(el.querySelector('[data-class-pick]'), { title: null, key: PLAYS_AS, columns: 2, value: who ? mine.id() || 'none' : null,
          options: who ? classOptions() : [], cancelLabel: 'Back', onCancel: () => onClose(),
          onPick: (v) => { say('Saving…'); keepClass(ctx, who, v).then((ok) => say(ok ? 'Saved.' : 'That could not be saved just now. Try again in a moment.')); } });
      };
      const mine = watchClass(ctx, draw);
      say('Looking…'); draw();
      mine.ready().then(() => { ready = true; say(personOf(ctx) ? '' : 'Sign in, and choose who this screen is for, to keep a class.'); draw(); });
      return { next: () => pick?.next(), prev: () => pick?.prev(), select: () => pick?.select(), back: () => (pick ? pick.back() : false), ready: () => mine.ready(),
        destroy() { if (dead) return; dead = true; mine.destroy(); try { pick?.destroy(); } catch { /* gone */ } } };
    },
  };
}
