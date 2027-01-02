// dnd_host.js -- DO NOT DISTURB ON A SCREEN (note HI 2, 2026-11-30). dnd.js holds the rules; this draws them.
//
// What a screen shows, for every person on the account whose Do not disturb is not off (Mike: "DND must be obvious ...
// so nobody forgets it is on"):
//   * A NOTICE in the screen's notice column (live_notices.js), with the person's name and what it is doing: "starts in
//     1:45", "paused 14:32", "on". On THEIR OWN screens the warning carries the question, "Do you need to step out
//     first?", with "Yes, wait" and "No, start now"; a pause carries "Done, start it". Every screen carries "End"
//     (Mike: "It ends by voice, from the Dial, or from any screen").
//   * A FRAME round the whole screen while it is on (`frame`, a setting, on by default): a notice in a corner is easy to
//     stop seeing, a frame is not. Still, no colour of its own (the theme's caption pair) and no movement (the flash and
//     motion settings).
//   * THE WORDS "Do not disturb", LARGE AND PLAIN, while it is on (Mike, 2026-11-30, row 2.382: the screens say "Do not
//     disturb", his words): the notice itself grows (`dnd-big`), with End beside it. On a screen that is not that
//     person's, their name under the words, small, so the room knows whose it is. The notice, not a sign of its own: a
//     separate sign at the top was tried and, on a narrow screen, covered the notice holding End (found 2026-11-30), and
//     one notice hiding another is the failure the notice column exists to prevent.
// THE QUESTION IS NOT A GATE. Nothing waits on it: nobody answering is "it starts", which dnd.js works out from the
// clock. The screen behind keeps doing what it was doing the whole time.
// The warning is SAID once on the person's own screen when it begins (`say`, the screen's output bus), so somebody not
// looking hears it.

// WHO IS ASKED (Mike, row 2.386; dnd.js "WHO IS ASKED"): the question shows on the screens of the people the warning
// asks (`ask` on the row), not on the speaker's. Their notice reads "Mike: Do not disturb starts in 1:45. Do you need to
// step out first?" with Yes / No; once they have said no it shows the countdown only. The speaker's own screen shows
// the countdown and "Start now". A pause shows Done to whoever said yes, to the others asked and to the speaker, and
// says who is stepping out ("paused: Robin is stepping out").
// ASKING (Mike, rows 2.479-2.480, note IA 2): no countdown. The asked see their OWN question (dnd.js questionOf, a setting
// on their row: "Do you need to leave your office for anything?") with Yes / No; the asker sees "Asking Lee..." with
// Cancel, and, once nobody has answered for the nudge time, "Start anyway" -- offered, never done by itself.
import { DND_KEY, dndNow, dndApply, dndPatch, noesOf, clockLeft, askedOf, questionOf, answerWords } from './dnd.js';
import { noticeStack } from './live_notices.js';
import { fitQuestion, fitKey } from './ask_fit.js';
import { newWords } from './browser_translate.js';
import { askEdge } from './ask_light.js';
import { signLetters, createLetterFill } from './dnd_sign.js';
import { dungeonNow, inStep } from './dnd_behind.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** How long "Do not disturb is over" stays by default (Design note 89.1 'ending'): the picture opens over 2.2 s (dnd_art.js
 *  DND_ART_MOTION.openMs), and four more seconds read four words; it goes by itself, so a longer one only covers the
 *  corner longer, and a shorter one cuts the opening off. Since 2026-12-02 a screen setting (dnd.js `dndEndingMs`, Rule
 *  1), passed in as `endingMs`; this is its default. */
export const DND_ENDING_MS = 6000;

/**
 * host            the screen's root element (the notice column goes in it, and the frame)
 * people()        async: [{ id, name }] -- everybody on this account whose DND is shown here
 * selfId()        the screen's person id ('' when none): whose question this screen asks
 * makePersonState (pid, key) -> a state handle ({ load, get, set, flush, subscribe, destroy }) or null
 * say(text)       optional: speak on this screen
 * frame()         optional: false to draw no frame (the screen's setting)
 * onChange(s)     optional: { active, people: [{ id, name, phase }] } whenever somebody's phase changes (the Dial)
 * askFor(pid, row) optional: async, whom a warning of `pid`'s asks ([person ids], dnd.js `askList`); absent or empty:
 *                 their own person, as before
 * now, setInterval, clearInterval: seams for the suites.
 */
export function createDndHost({ host, people, selfId = () => '', makePersonState, say = null, frame = () => true,
  now = () => Date.now(), setInterval: setI = (f, ms) => setInterval(f, ms), clearInterval: clearI = (t) => clearInterval(t),
  label = () => '', onChange = null, askFor = null,
  // (note IA 1, 2026-12-10) a screen set to nobody: it shows everybody's Do not disturb, and while one asks it says why it
  // is not asked here (the screen's person decides who answers on it), so a question that reaches nobody is not a mystery.
  noPerson = false,
  // (2026-12-02, row 2.388) the theme's picture beside the words while it is on or paused (dnd_art.js): `artKey()` says
  // which ('' = none: the setting off, or no screen to draw for), `picture(phase)` draws it. Drawn again only when the
  // key or the phase changes, never on the second's tick, so its slow loops are not restarted.
  artKey = () => '', picture = null,
  // (2026-12-02) how long "Do not disturb is over" stays, in ms (the screen's setting, dnd.js `dndEndingMs`).
  endingMs = () => DND_ENDING_MS,
  // (2026-12-13, notes JI 3 and JJ 5; dnd.js askLookOf) how a question to THIS screen's person shows: 'large' or 'corner'
  // (the default here, so a caller from before draws what it always did), and `askBox()`, the element a large question
  // goes in (the person's notifications space on the dashboard), or null: over the whole screen.
  askLook = () => 'corner', askBox = () => null,
  // (Mike, 2026-12-31) what makes a large question catch the eye from the side: 'move' | 'still' | 'off' (dnd.js `askGlowOf`), and
  // `chime()`, one soft sound just before the question is said to the person being asked.
  askGlow = () => 'off', chime = null,
  // (Mike, 2027-01-01) `sign(into)`: how "Do not disturb" itself looks while it is on, in the panel `into` or (null) the corner:
  // 'words' | 'hotel' | 'theme' | 'dungeon' | 'own' (dnd.js `dndSignOf`; the default here is what it always was). `ownPicture()`: the address of their
  // own picture. `calm()`: nothing moves. `onAnswer(words)`: the people this screen's person asked have answered.
  sign = () => 'theme', ownPicture = () => '', calm = () => false, onAnswer = null,
  // (Mike, 2027-01-01) `moving()`: which moving material is inside the large letters, '' for none, and `paints`, what draws it (fill_paint.js).
  moving = () => '', paints = null,
  setTimeout: setT = (f, ms) => setTimeout(f, ms), clearTimeout: clearT = (t) => clearTimeout(t) } = {}) {
  if (!host) throw new Error('createDndHost: a host element is required');
  const doc = host.ownerDocument;
  const rows = new Map();          // pid -> { name, st, off, el }
  const spoken = new Set();        // `${pid}:${setAt}` warnings already said
  const later = new Set();         // `${pid}:${setAt}` large questions put off to the corner ("Later") on this screen
  let frameEl = null;
  const edgeKey = {};              // the light at the screen's edge while a question waits here (ask_light.js)
  let lastSig = null;              // whose phase onChange last told
  let ticker = null;
  let torn = false;
  // The screen turned, or its bar changed size: the question is fitted again (ask_fit.js).
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if ([...rows.values()].some((r) => r.el?.classList.contains('dnd-ask-big'))) paint(); }) : null;
  sized?.observe(host);

  function rowOf(pid) { try { return rows.get(pid)?.st?.get?.() || {}; } catch { return {}; } }

  async function write(pid, act, opts = {}) {
    const r = rows.get(pid);
    if (!r || !r.st) return false;
    let ask = opts.ask;
    if ((act === 'warn' || act === 'start' || act === 'ask') && ask == null && typeof askFor === 'function') {
      try { ask = (await askFor(pid, rowOf(pid))) || []; } catch (err) { console.error('dnd: whom to ask', err); ask = []; }
    }
    let who = '';
    try { who = selfId() || ''; } catch { who = ''; }
    const prev = rowOf(pid);
    const next = dndApply(prev, act, now(), { by: label() || '', who, ...opts, ...(ask ? { ask } : {}) });
    if (!next) return false;
    // dndPatch: the save merges, so an old field (a "no" from the last ask) is cleared by name (dnd.js argues it).
    try { r.st.set(dndPatch(prev, next)); await r.st.flush?.(); } catch (err) { console.error('dnd: saving', err); return false; }
    paint();
    return true;
  }

  // (2026-12-02, Design note 89.1 'ending') IT JUST ENDED, seen here: "Do not disturb is over" with the picture opening once,
  // then the notice goes by itself (DND_ENDING_MS). In words alone when the sign is not the theme's picture. Only for an end this
  // screen SAW (a screen loaded after it ended shows nothing), never a gate: no button, nothing waits on it.
  function ending(pid, r, mine) {
    let key = '', svg = '', look = 'theme';
    try { look = sign(null) || 'theme'; } catch { look = 'theme'; }
    if (look === 'theme' && typeof picture === 'function') { try { key = artKey() || ''; } catch { key = ''; } }
    if (!r.el || (look === 'theme' && !key)) { r.el?.remove(); r.el = null; return; }
    if (key) { try { svg = picture('ending') || ''; } catch (err) { console.error('dnd: the picture', err); svg = ''; } }
    if (key && !svg) { r.el.remove(); r.el = null; return; }
    r.el.classList.remove('dnd-big');
    delete r.el.dataset.sign;
    r.el.dataset.phase = 'ending';
    r.el.dataset.sig = 'ending';
    r.el.dataset.art = `ending|${key}`;
    r.el.innerHTML = `<span class="dnd-art" aria-hidden="true"${svg ? '' : ' hidden'}>${svg}</span><span class="ml-word">${esc(`${mine ? '' : `${r.name || 'Somebody'}: `}Do not disturb is over`)}</span>`;
    const el = r.el;
    let ms = DND_ENDING_MS;
    try { const v = Number(endingMs()); if (Number.isFinite(v) && v > 0) ms = v; } catch { ms = DND_ENDING_MS; }
    r.endT = setT(() => { r.endT = null; if (r.el === el) { el.remove(); r.el = null; } }, ms);
  }

  function noticeFor(pid, r) {
    const ph = dndNow(rowOf(pid), now());
    const mine = !!pid && pid === selfId();
    const was = r.lastPhase;
    r.lastPhase = ph.phase;
    if (mine && was === 'asking' && typeof onAnswer === 'function') {
      const line = answerWords(rowOf(pid), ph.phase, pid, (id) => rows.get(id)?.name || '');
      if (line) { try { onAnswer(line); } catch (err) { console.error('dnd: the answer', err); } }
      // Nobody has answered by the time this screen offers to start anyway: that is told too, once for each time of asking.
      const since = rowOf(pid).setAt, left = askedOf(rowOf(pid), pid).filter((id) => id !== pid && !noesOf(rowOf(pid)).includes(id));
      if (ph.phase === 'asking' && ph.nudge && left.length && r.lateFor !== since) {
        r.lateFor = since;
        try { onAnswer(`No answer yet from ${left.map((id) => rows.get(id)?.name || 'somebody').join(' or ')}`); } catch (err) { console.error('dnd: no answer', err); }
      }
    }
    if (ph.phase === 'off') {
      if (r.endT != null) return null;                                     // already showing that it ended
      if (was === 'on' || was === 'paused') { ending(pid, r, mine); return null; }
      r.el?.remove(); r.el = null; return null;
    }
    if (r.endT != null) { clearT(r.endT); r.endT = null; }                // on again before the ending went
    if (!r.el) {
      r.el = doc.createElement('div');
      r.el.className = 'live-note dnd-live';
      r.el.dataset.dndPerson = pid;
      r.el.addEventListener('click', (e) => {
        const b = e.target instanceof Element ? e.target.closest('[data-dnd-act]') : null;
        if (!b) return;
        // Later: this screen only, nothing written; the question goes to the corner and stays there for this ask.
        if (b.dataset.dndAct === 'later') { later.add(`${pid}:${rowOf(pid).setAt}`); paint(); return; }
        write(pid, b.dataset.dndAct);
      });
      noticeStack(host).append(r.el);
    }
    const who = mine ? '' : `${r.name || 'Somebody'}: `;
    const row0 = rowOf(pid);
    const self = (() => { try { return selfId() || ''; } catch { return ''; } })();
    const asked = !!self && askedOf(row0, pid).includes(self);
    const saidNo = asked && noesOf(row0).includes(self);   // only this ask's no's (dnd.js noesOf)
    let words = '', btns = [];
    const waitingOn = () => askedOf(row0, pid).filter((id) => id !== pid && !noesOf(row0).includes(id))
      .map((id) => rows.get(id)?.name || '').filter(Boolean);
    let cancel = false;
    if (ph.phase === 'asking') {
      if (asked && !saidNo) {
        words = `${mine ? '' : `${r.name || 'Somebody'} would like Do not disturb. `}${questionOf(rowOf(self))}`;
        btns = [['yes', 'Yes'], ['no', 'No']];
      } else {
        const names = waitingOn();
        const list = names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join(' and ');
        words = `${who}Do not disturb: asking${list ? ` ${list}` : ''}…`;
        if (mine && ph.nudge) btns = [['now', 'Start anyway']];
      }
      cancel = mine;
    } else if (ph.phase === 'warning') {
      words = `${who}Do not disturb starts in ${clockLeft(ph.startsAt - now())}`;
      if (asked && !saidNo) { words += '. Do you need to step out first?'; btns = [['yes', 'Yes, wait'], ['no', 'No, start now']]; }
      else if (mine) btns = [['now', 'Start now']];
    } else if (ph.phase === 'paused') {
      // (Mike, row 2.382) No limit by default: paused until Done, so no countdown. Who is stepping out, when known.
      const by = row0.pausedBy && row0.pausedBy !== self ? (rows.get(row0.pausedBy)?.name || '') : '';
      const out = by ? `: ${by} is stepping out` : '';
      words = ph.until == null ? `${who}Do not disturb paused${out}` : `${who}Do not disturb paused${out} (${clockLeft(ph.until - now())})`;
      if (mine || asked) btns = [['done', 'Done, start it']];
    } else {
      // ON: Mike's words, large and plain (row 2.382), and whose, small, on a screen that is not theirs.
      words = 'Do not disturb';
    }
    if (noPerson && (ph.phase === 'asking' || ph.phase === 'warning')) words += ' (This screen is nobody’s, so nobody is asked here. Choose whose screen it is with the person button.)';
    // While asking, the asker's End is "Cancel" (nothing has started to end); the act is the same.
    btns.push(['off', cancel ? 'Cancel' : 'End']);
    // (2026-12-13, notes JI 3 and JJ 5) A QUESTION TO THIS SCREEN'S PERSON, LARGE: over the screen, or in their notifications
    // space, with Later to put it in the corner. Only while it is a question for them; answered, it is the notice again.
    const questionHere = asked && !saidNo && (ph.phase === 'asking' || ph.phase === 'warning');
    let look = 'corner';
    try { look = askLook() === 'large' ? 'large' : 'corner'; } catch { look = 'corner'; }
    const big = questionHere && look === 'large' && !later.has(`${pid}:${row0.setAt}`);
    if (big) btns.push(['later', 'Later']);
    // (Mike, 2026-12-14) ON, and this screen has a notifications space on the dashboard: "Do not disturb" and the theme's
    // picture fill that space ("any panels set for notifications show whatever sort of graphic/animation we have"), as the
    // question did. No space: the large notice in the column, as before.
    const onHere = ph.phase === 'on';
    let into = null;
    if (big || onHere) { try { into = askBox() || null; } catch { into = null; } }
    // Its answers did not fit in that space, as it is now: over the whole screen instead.
    const ask = big ? `${words}|${btns.join()}` : '';
    if (big && into && r.small === fitKey({ host, into }, ask)) into = null;
    const parent = big ? (into || host) : (onHere && into ? into : noticeStack(host));
    if (r.el.parentElement !== parent) parent.append(r.el);
    r.el.classList.toggle('dnd-ask-big', big);
    let glow = 'off';
    if (questionHere && !later.has(`${pid}:${row0.setAt}`)) { try { glow = askGlow() || 'off'; } catch { glow = 'off'; } }
    if (glow === 'off') delete r.el.dataset.askGlow; else r.el.dataset.askGlow = glow;
    r.el.classList.toggle('dnd-ask-in-space', big && !!into);
    r.el.classList.toggle('dnd-on-in-space', !big && onHere && !!into);
    // A named group, not a dialog: nothing behind it is made inert, and it takes no focus (as the notifications pop-up).
    if (big) { r.el.setAttribute('role', 'group'); r.el.setAttribute('aria-label', 'Do not disturb question'); }
    else { r.el.removeAttribute('role'); r.el.removeAttribute('aria-label'); }
    r.el.dataset.phase = ph.phase;
    r.el.classList.toggle('dnd-big', ph.phase === 'on');
    // The buttons are drawn again only when WHICH buttons changes, never on the second's tick: a button replaced between
    // a finger going down and coming up is a press that never happens.
    const sig = btns.map((b) => `${b[0]}:${b[1]}`).join();
    if (r.el.dataset.sig !== sig) {
      r.el.dataset.sig = sig;
      r.el.innerHTML = '<span class="dnd-letters" hidden></span><span class="dnd-art" aria-hidden="true" hidden></span>'
        + '<span class="ml-dot" aria-hidden="true"></span><span class="ml-word"></span><span class="dnd-who" hidden></span>'
        + btns.map(([act, text]) => `<button type="button" class="dnd-btn${act === 'yes' || act === 'no' ? ' ask-lit' : ''}" data-dnd-act="${act}">${esc(text)}</button>`).join('');
      delete r.el.dataset.art;
    }
    // Which sign (dnd_sign.js): asked again on every paint, since a panel's background can change under it.
    let signNow = 'theme', still = false;
    try { signNow = sign(into) || 'theme'; } catch { signNow = 'theme'; }
    const kit = onHere && signNow === 'dungeon' ? dungeonNow(() => paint()) : null;
    if (signNow === 'dungeon' && !kit) signNow = 'words';                 // until it is here, and if it can't come
    try { still = !!calm(); } catch { still = false; }
    if (onHere) r.el.dataset.sign = signNow; else delete r.el.dataset.sign;
    if (still) r.el.dataset.motion = 'still'; else delete r.el.dataset.motion;
    // The picture: on or paused only (a countdown is a question, not a state to look at).
    const artEl = r.el.querySelector('.dnd-art');
    if (artEl) {
      let key = '';
      if ((ph.phase === 'on' || ph.phase === 'paused') && signNow === 'theme' && typeof picture === 'function') { try { key = artKey() || ''; } catch { key = ''; } }
      if (kit) key = `dungeon|${words}`;
      if (onHere && signNow === 'own') { try { key = `own|${ownPicture() || ''}`; } catch { key = ''; } }
      const sigArt = key ? `${ph.phase}|${key}` : '';
      if ((r.el.dataset.art || '') !== sigArt) {
        let svg = '';
        if (sigArt && signNow === 'own') svg = `<img alt="" src="${esc(key.slice(4))}">`;
        else if (sigArt && kit) svg = kit.dungeonHtml(words);
        else if (sigArt) { try { svg = picture(ph.phase) || ''; } catch (err) { console.error('dnd: the picture', err); svg = ''; } }
        artEl.innerHTML = svg;
        artEl.hidden = !svg;
        if (sigArt && svg) r.el.dataset.art = sigArt; else delete r.el.dataset.art;
      }
    }
    const w = r.el.querySelector('.ml-word');
    if (w && newWords(w, words)) w.textContent = words;
    // ON, as its words: letter by letter, so the color can go round them; `.ml-word` is then for a screen reader only.
    const lettersEl = r.el.querySelector('.dnd-letters');
    if (lettersEl) {
      const show = onHere && (signNow === 'words' || signNow === 'hotel');
      const text = show ? w?.textContent || words : '';                   // as the browser translated it, when it did
      if (show && lettersEl.dataset.of !== text) { lettersEl.innerHTML = signLetters(text); lettersEl.dataset.of = text; }
      lettersEl.hidden = !show;
      const sheet = lettersEl.querySelector('.dnd-sheet');
      let of = ''; try { of = show && signNow === 'words' ? moving() || '' : ''; } catch { of = ''; }
      if (sheet) { try { letterFill?.put(sheet, of); } catch (err) { console.error('dnd: inside the letters', err); } }
    }
    if (big) {
      for (const b of host.querySelectorAll('.k-controls, .tb-bar')) sized?.observe(b);
      const key = fitKey({ host, into }, ask);
      if (r.fit !== key) {
        r.fit = key;
        if (!fitQuestion(r.el, { host, into }) && into) { r.small = key; r.fit = ''; return noticeFor(pid, r); }
      }
    } else r.fit = '';
    const whoEl = r.el.querySelector('.dnd-who');
    if (whoEl) {
      const name = ph.phase === 'on' && !mine ? (r.name || 'Somebody') : '';
      if (newWords(whoEl, name)) whoEl.textContent = name;
      whoEl.hidden = !name;
    }
    // Said once when a warning begins: the question on an asked person's screen ("Mike's do not disturb starts in 2
    // minutes. Do you need to step out first?"); on the speaker's own, who is being asked.
    const key = `${pid}:${row0.setAt}`;
    if ((asked || mine) && ph.phase === 'asking' && !spoken.has(key) && typeof say === 'function') {
      spoken.add(key);
      if (asked && !saidNo && !mine && typeof chime === 'function') { try { chime(); } catch (err) { console.error('dnd: the chime', err); } }
      const names = waitingOn();
      const line = asked && !saidNo
        ? `${mine ? '' : `${r.name || 'Somebody'} would like do not disturb. `}${questionOf(rowOf(self))}`
        : `Asking ${names.length > 2 ? 'everybody' : (names.join(' and ') || 'about do not disturb')}.`;
      try { say(line); } catch (err) { console.error('dnd: saying the question', err); }
    }
    if ((asked || mine) && ph.phase === 'warning' && !spoken.has(key) && typeof say === 'function') {
      spoken.add(key);
      const mins = Math.max(1, Math.round((ph.startsAt - now()) / 60000));
      const when = `starts in ${mins} minute${mins === 1 ? '' : 's'}`;
      const askedNames = askedOf(row0, pid).filter((id) => id !== pid).map((id) => rows.get(id)?.name).filter(Boolean);
      let line;
      if (asked) line = `${mine ? 'Do not disturb' : `${r.name || 'Somebody'}'s do not disturb`} ${when}. Do you need to step out first?`;
      else line = `Do not disturb ${when}.${askedNames.length ? ` Asking ${askedNames.length > 2 ? 'everybody' : askedNames.join(' and ')}.` : ''}`;
      try { say(line); } catch (err) { console.error('dnd: saying the warning', err); }
    }
    return ph.phase;
  }

  const letterFill = paints ? createLetterFill(paints) : null;
  function paint() {
    if (torn) return;
    const phases = [];
    for (const [pid, r] of rows) { const p = noticeFor(pid, r); if (p) phases.push(p); }
    letterFill?.sweep();
    const on = phases.includes('on');
    // In step with every other sign of it (dnd_behind.js). One that has just been put somewhere has begun again from its own start.
    if (on) for (const r of rows.values()) if (r.lastPhase === 'on') inStep(r.el);
    let want = false;
    try { want = on && frame() !== false; } catch { want = on; }
    if (want && !frameEl) {
      frameEl = doc.createElement('div');
      frameEl.className = 'dnd-frame';
      frameEl.setAttribute('aria-hidden', 'true');
      host.append(frameEl);
    } else if (!want && frameEl) { frameEl.remove(); frameEl = null; }
    const lit = [...rows.values()].map((r) => r.el?.dataset.askGlow || '').find(Boolean) || '';
    askEdge(host, edgeKey, lit);
    // A second's tick only while something counts down.
    // (Asking, until its nudge: so "Start anyway" appears on time. A once-a-second repaint changes nothing on screen.)
    const counting = [...rows.keys()].some((pid) => { const n = dndNow(rowOf(pid), now());
      return n.phase === 'warning' || (n.phase === 'paused' && n.until != null) || (n.phase === 'asking' && !n.nudge); });
    if (counting && ticker == null) ticker = setI(() => paint(), 1000);
    else if (!counting && ticker != null) { clearI(ticker); ticker = null; }
    // Told only when somebody's phase changes, never on the second's tick (the Dial's Quiet entry listens).
    const sig = [...rows.keys()].map((pid) => `${pid}:${dndNow(rowOf(pid), now()).phase}`).join();
    if (sig !== lastSig) { lastSig = sig; tell(); }
  }

  /** onChange({ active, people }): active is anybody's Do not disturb not off. */
  function tell() {
    if (typeof onChange !== 'function') return;
    const people = [...rows].map(([id, r]) => { const n = dndNow(rowOf(id), now());
      return { id, name: r.name, phase: n.phase, ...(n.phase === 'on' ? { since: n.since } : {}) }; });
    try { onChange({ active: people.some((p) => p.phase !== 'off'), people }); } catch (err) { console.error('dnd: telling', err); }
  }

  async function watch() {
    let list = [];
    try { list = (await people()) || []; } catch (err) { console.error('dnd: the people', err); list = []; }
    if (torn) return;
    for (const p of list) {
      if (!p || !p.id || rows.has(p.id)) { if (p && rows.has(p.id)) rows.get(p.id).name = p.name || rows.get(p.id).name; continue; }
      let st = null;
      try { st = makePersonState?.(p.id, DND_KEY) || null; } catch { st = null; }
      if (!st) continue;
      const r = { name: p.name || '', st, off: null, el: null };
      rows.set(p.id, r);
      try { r.off = st.subscribe?.(() => paint()) || null; } catch { r.off = null; }
      try { await st.load?.(); } catch { /* offline: shown when it loads */ }
      if (torn) return;
      // Kept up to date: another screen's "End", or the person's own answer on their screen, shows here within a push
      // (or a poll, with none). Without this the row is read once and never again (found 2026-11-30, live).
      try { st.startPolling?.(); } catch (err) { console.error('dnd: keeping up', err); }
    }
    paint();
  }
  const ready = watch();

  return {
    ready,
    /** A command for a person (the screen's own when none is named): act 'warn' | 'now' | 'yes' | 'no' | 'done' | 'off'. */
    async command(act, { personId = '', minutes, by, ask } = {}) {
      await ready;
      let pid = personId || selfId();
      // (row 2.386) A yes, a no or a Done from a switch, a key or the Dial on an ASKED person's screen answers the
      // question up there: the Do not disturb that asks them (somebody else's), not their own.
      if (!personId && (act === 'yes' || act === 'no' || act === 'done')) {
        const self = selfId();
        const want = act === 'done' ? ['paused'] : ['warning', 'asking'];
        const theirs = [...rows.keys()].find((id) => want.includes(dndNow(rowOf(id), now()).phase) && askedOf(rowOf(id), id).includes(self));
        if (theirs) pid = theirs;
      }
      // 'off' with nobody named ends EVERY Do not disturb this screen shows (the band's End is per person).
      if (act === 'off' && !personId) {
        let any = false;
        for (const id of rows.keys()) if (await write(id, 'off', { by })) any = true;
        return any;
      }
      return write(pid, act, { minutes, by, ask });   // `ask`: whom, this once ("ask <name> about do not disturb")
    },
    /** The phase of each person shown, for the suites and the Dial: [{ id, name, phase }]. */
    status: () => [...rows].map(([id, r]) => ({ id, name: r.name, ...dndNow(rowOf(id), now()) })),
    refresh: () => watch(),
    /** Say the state again (a panel that came later asked). */
    tell,
    paint,
    destroy() {
      torn = true;
      sized?.disconnect();
      if (ticker != null) { clearI(ticker); ticker = null; }
      for (const r of rows.values()) { try { r.off?.(); } catch { /* gone */ } try { r.st?.destroy?.(); } catch { /* gone */ } if (r.endT != null) { try { clearT(r.endT); } catch { /* gone */ } } r.el?.remove(); }
      rows.clear();
      frameEl?.remove(); frameEl = null;
      askEdge(host, edgeKey, '');
      letterFill?.destroy();
    },
  };
}
