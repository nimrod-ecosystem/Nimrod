// modules/kitchen_measures.js -- KITCHEN MEASURES (type 'kitchen_measures'): halve, double or triple an amount in a recipe,
// and the fewest scoops that measure it with the spoons and cups somebody owns (second game jam, 2026-12-24).
//
// Practical, not a game. Pick how much the recipe says (¾ cup) and the change (half). It shows, and can say:
//   "Half of ¾ cup is 6 tablespoons: ¼ cup and 2 tablespoons."
// When the person's own set cannot make it exactly, it says the nearest and whether that is a little under or over. Below
// it, "What it equals": the amount picked in the other US measures and in milliliters.
//
// CHECKED FIRST (register --find measure / cups / convert / recipe, and the repo): the calculator does arithmetic and knows
// no units; nothing converts kitchen measures. So this is new, and it uses the shared pieces: control_walk.js for one
// switch, the speech layer's answer seam for button names (town.js does the same), ctx.output.say, ctx.state.
//
// THE SUMS AND THE WORDS are kitchen_units.js (2026-12-26), shared with the recipe book; the NIST facts are in its head.
// THE NUMBER AND THE MEASURE ARE PICKED APART (Mike, 2026-12-25: "I would just have it so you select the number separately from
// the measurement. So you would select 1 or a half or a quarter, and then you would select teaspoon or tablespoon or cup"). The
// pick is still kept as one id ('cup34'), made of the two, so a pick saved before this opens as it was.
// A WHOLE RECIPE is the Recipe book's (modules/recipe_book.js).
//
// EVERY WAY IN:
//   * ONE SWITCH / TWO: control_walk.js steps every button in reading order and wraps; `select` presses the lit one
//     (the first press only lights, the walk's own rule). No timed or quick press anywhere.
//   * TOUCH and KEYBOARD: they are ordinary buttons (Tab, Enter, Space).
//   * VOICE: while it listens (`listenForButtons`, for `listenMs` after a press), saying a button's name
//     ("three quarters of a cup", "double", "say it") presses that button, through the speech layer's answer seam
//     (input_speech.js `speech/grammar` / `speech/answer`, as town.js does). With the wake phrase, "next" and "select"
//     walk it like any module (actions.js MODULE_VERBS).
// LEFT ALONE it keeps showing the last answer and its card. Nothing moves, flashes, or waits for anybody. The only timer
// ends the listening window (a setting); it never needs a press.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { SPEECH_GRAMMAR_TOPIC, SPEECH_ANSWER_TOPIC, UNKNOWN_WORD, normalize } from '../input_speech.js';
import { esc } from '../quiz_flow.js';
import { UNIT, MEASURES, NAMES, NUMW, ORD, mixed, writeNum, writeQty, sayQty, amountName, measureText, measureSaid, scoopWords, joinAnd, bestExact, nearest,
  ownKey, ownFields, ownedMeasures, toMl } from '../kitchen_units.js';
export const TYPE = 'kitchen_measures';
export { UNIT, MEASURES, writeQty, sayQty, amountName, bestExact, nearest, ownedMeasures, toMl };

// THE NUMBERS AND THE MEASURES A RECIPE SAYS, to pick from, smallest first. Ten numbers: the ones on measuring spoons and cups,
// then 1½, 2 and 3; anything else is a job for the recipe book, which takes any number.
export const NUMBERS = Object.freeze([
  ['18', 1, 8], ['14', 1, 4], ['13', 1, 3], ['12', 1, 2], ['23', 2, 3], ['34', 3, 4], ['1', 1, 1], ['112', 3, 2], ['2', 2, 1], ['3', 3, 1],
].map(([id, n, d]) => Object.freeze({ id, n, d })));
export const SPOONS = Object.freeze([['tsp', 'Teaspoon'], ['tbsp', 'Tablespoon'], ['cup', 'Cup']].map(([id, label]) => Object.freeze({ id, label })));
/** Every number of every measure: { id: 'cup34', num: '34', unit: 'cup', n, d, u }. */
export const AMOUNTS = Object.freeze(SPOONS.flatMap(({ id: unit }) => NUMBERS.map((x) => Object.freeze({ id: `${unit}${x.id}`, num: x.id, unit, n: x.n, d: x.d,
  u: (UNIT[unit] * x.n) / x.d }))));

// THE CHANGES. `lead` starts the sentence.
export const CHANGES = Object.freeze([
  { id: 'half', n: 1, d: 2, label: 'Half', lead: 'Half of' },
  { id: 'third', n: 1, d: 3, label: 'A third', lead: 'A third of' },
  { id: 'twothirds', n: 2, d: 3, label: 'Two thirds', lead: 'Two thirds of' },
  { id: 'same', n: 1, d: 1, label: 'The same', lead: '' },
  { id: 'double', n: 2, d: 1, label: 'Double', lead: 'Double' },
  { id: 'triple', n: 3, d: 1, label: 'Triple', lead: 'Triple' },
].map(Object.freeze));

// The first pick, before anybody has chosen: ¾ cup halved, the example the panel is easiest to read from. Any pick will do.
export const PICK_DEFAULT = Object.freeze({ pickAmount: 'cup34', pickChange: 'half' });
// Listening for button names, as town.js argues for place names: FOR, "double" said with flour on both hands is the
// point. AGAINST: while it listens, words said without the wake phrase go here, and the speech layer quiets music and
// videos beside it, as for any game that listens. So nothing here turns a microphone on: that is the person's own voice setting
// (`speechOn`). And with it on, this waits for a press (2026-12-25): a panel nobody has touched does not quiet the room. A minute after
// a press bounds it; "as long as it shows", which somebody has to choose, and off are each one setting away.
const LISTEN_DEFAULT_MS = 60000;

export const KITCHEN_DEFAULTS = Object.freeze({
  ...Object.fromEntries(MEASURES.map((m) => [ownKey(m.id), m.own])),
  // Milliliters ON: they cost one line, and a recipe from outside the US is in them. AGAINST: clutter; one setting.
  showMl: true,
  // Said aloud ON: it speaks only when somebody presses something, so the voice is always wanted (ask_ball's argument),
  // and a cook's eyes are on the bowl. AGAINST: a room where it should be read, not heard; one setting.
  sayAloud: true,
  listenForButtons: true,
  listenMs: LISTEN_DEFAULT_MS,
  ...PICK_DEFAULT,
});

// ---- settings in force ---------------------------------------------------------------------------------------------------
const LISTEN_CHOICES = [30000, 60000, 300000, 0];
/** The settings and pick in force, every value checked. PURE. */
export function kitchenConfig(s = {}) {
  const c = { ...KITCHEN_DEFAULTS, ...(s && typeof s === 'object' ? s : {}) };
  for (const m of MEASURES) c[ownKey(m.id)] = typeof c[ownKey(m.id)] === 'boolean' ? c[ownKey(m.id)] : m.own;
  c.showMl = c.showMl !== false; c.sayAloud = c.sayAloud !== false; c.listenForButtons = c.listenForButtons !== false;
  c.listenMs = LISTEN_CHOICES.includes(Number(c.listenMs)) ? Number(c.listenMs) : LISTEN_DEFAULT_MS;
  if (!AMOUNTS.some((a) => a.id === c.pickAmount)) c.pickAmount = PICK_DEFAULT.pickAmount;
  if (!CHANGES.some((x) => x.id === c.pickChange)) c.pickChange = PICK_DEFAULT.pickChange;
  return c;
}

// ---- the answer ----------------------------------------------------------------------------------------------------------
const FILL = { '1/2': 'halfway', '1/3': 'a third full', '2/3': 'two thirds full', '1/4': 'a quarter full', '3/4': 'three quarters full' };
/** The whole answer for an amount, a change and the measures owned: { u, exact, text, spoken, scoops }. PURE. */
export function answerFor(amountId, changeId, owned) {
  const a = AMOUNTS.find((x) => x.id === amountId) || AMOUNTS[0];
  const ch = CHANGES.find((x) => x.id === changeId) || CHANGES[0];
  const u = (a.u * ch.n) / ch.d;            // whole, by the choice of UNIT (see the header)
  const from = { text: writeQty(a.n, a.d, a.unit), spoken: sayQty(a.n, a.d, a.unit) };
  const total = amountName(u);
  const lead = (w) => (ch.lead ? `${ch.lead} ${w}` : w);
  const head = {
    text: ch.id === 'same' ? `${from.text}` : `${lead(from.text)} is ${total.text}`,
    spoken: ch.id === 'same' ? `${from.spoken}` : `${lead(from.spoken)} is ${total.spoken}`,
  };
  const ms = owned.slice().sort((x, y) => y.u - x.u);
  if (!ms.length) {
    const end = 'Choose the measures you have in this panel’s settings.';
    return { u, exact: false, scoops: [], text: `${head.text}. ${end}`, spoken: `${head.spoken}. ${end}` };
  }
  const bySize = new Map(ms.map((m) => [m.u, m]));
  const words = (counts) => counts.map(([x, k]) => scoopWords(bySize.get(x), k));
  const list = (counts) => { const w = words(counts); return { text: joinAnd(w.map((x) => x.text)), spoken: joinAnd(w.map((x) => x.spoken)) }; };
  const scoops = (counts) => counts.map(([x, k]) => ({ id: bySize.get(x).id, k }));
  const smallest = ms[ms.length - 1];
  const exact = bestExact(u, ms.map((m) => m.u));
  if (exact) {
    const l = list(exact.counts);
    const one = exact.scoops === 1;
    if (ch.id === 'same') {
      return { u, exact: true, scoops: scoops(exact.counts),
        text: one ? `${head.text} is one scoop of your ${l.text} measure.` : `${head.text}: ${l.text}.`,
        spoken: one ? `${head.spoken} is one scoop of your ${l.spoken} measure.` : `${head.spoken}: ${l.spoken}.` };
    }
    // One line when the scoops ARE the total ("Triple 1 teaspoon is 1 tablespoon."); else both ("... is 2 tablespoons: ⅛ cup.").
    const same = l.text === total.text;
    return { u, exact: true, scoops: scoops(exact.counts),
      text: same ? `${head.text}.` : `${head.text}: ${l.text}.`, spoken: same ? `${head.spoken}.` : `${head.spoken}: ${l.spoken}.` };
  }
  if (u < smallest.u) {
    // Less than the smallest measure owned: fill that one part way, which is how a cook does it.
    const m = mixed(u, smallest.u);
    const f = FILL[`${m.n}/${m.d}`] || `about ${Math.round((100 * u) / smallest.u)} percent full`;
    const t = `That is less than your smallest measure: fill the ${measureText(smallest)} ${f}.`;
    const sp = `That is less than your smallest measure: fill the ${measureSaid(smallest)} ${f}.`;
    return { u, exact: false, scoops: [{ id: smallest.id, k: 1 }], partial: true, text: `${head.text}. ${t}`, spoken: `${head.spoken}. ${sp}` };
  }
  const near = nearest(u, ms.map((m) => m.u));
  const l = list(near.counts);
  const side = near.under ? 'a little under' : 'a little over';
  return { u, exact: false, near: near.u, under: near.under, scoops: scoops(near.counts),
    text: `${head.text}. Nearest with your measures: ${l.text}, ${side}.`,
    spoken: `${head.spoken}. Nearest with your measures: ${l.spoken}, ${side}.` };
}

// The rows, smallest unit first, each shown only where it reads as a kitchen amount:
//   teaspoons always; tablespoons from ½ tablespoon (as tablespoons and teaspoons); fluid ounces from ½ fl oz (1 tbsp);
//   cups from ⅛ cup (2 tbsp); pints from ¼ pint (½ cup); quarts from ¼ quart (1 cup); gallons from ¼ gallon (1 quart).
// The amount's own unit is left out ("½ cup equals ½ cup" says nothing).
const ROWS = [
  ['tsp', 0], ['tbsp', UNIT.tbsp / 2], ['floz', UNIT.floz / 2], ['cup', UNIT.cup / 8], ['pint', UNIT.pint / 4],
  ['quart', UNIT.quart / 4], ['gallon', UNIT.gallon / 4],
];
/** The amount `amountId` in the other US measures, and in mL when `ml`: [{ unit, text, spoken }]. PURE. */
export function equivalents(amountId, { ml = true } = {}) {
  const a = AMOUNTS.find((x) => x.id === amountId) || AMOUNTS[0];
  const out = [];
  for (const [unit, from] of ROWS) {
    if (unit === a.unit || a.u < from) continue;
    if (unit === 'tbsp' && a.u >= UNIT.tbsp && a.u % (UNIT.tbsp / 2)) {
      const t = Math.floor(a.u / UNIT.tbsp), r = a.u % UNIT.tbsp;
      out.push({ unit, text: `${writeQty(t, 1, 'tbsp')} and ${writeQty(r, UNIT.tsp, 'tsp')}`, spoken: `${sayQty(t, 1, 'tbsp')} and ${sayQty(r, UNIT.tsp, 'tsp')}` });
      continue;
    }
    out.push({ unit, text: writeQty(a.u, UNIT[unit], unit), spoken: sayQty(a.u, UNIT[unit], unit) });
  }
  if (ml) { const m = toMl(a.u); out.push({ unit: 'ml', text: m.text, spoken: m.spoken }); }
  return out;
}
/** "¾ cup equals ..." for reading aloud. PURE. */
export function equalsWords(amountId, opts) {
  const a = AMOUNTS.find((x) => x.id === amountId) || AMOUNTS[0];
  const w = `${sayQty(a.n, a.d, a.unit)} equals ${joinAnd(equivalents(amountId, opts).map((r) => r.spoken))}.`;
  return w[0].toUpperCase() + w.slice(1);
}

// ---- voice: the buttons' names -------------------------------------------------------------------------------------------
/** The ways each amount can be said (letters only: the speech layer's `normalize` drops digits). PURE. */
export function amountPhrases(a) {
  const [one, many] = NAMES[a.unit];
  const m = mixed(a.n, a.d);
  const ord = ORD[m.d];
  if (!m.n) return m.w === 1 ? [`one ${one}`, `a ${one}`] : [`${NUMW[m.w]} ${many}`];
  if (m.w) return [`${NUMW[m.w]} and a half ${many}`, `a ${one} and a half`, `${NUMW[m.w]} and a half ${one}`];
  if (m.d === 2) return [`half a ${one}`, `a half ${one}`, `half ${one}`, `one half ${one}`];
  const an = /^[aeiou]/.test(ord) ? 'an' : 'a';
  if (m.n === 1) return [`${an} ${ord} ${one}`, `${ord} ${one}`, `one ${ord} ${one}`, `${an} ${ord} of a ${one}`];
  return [`${NUMW[m.n]} ${ord}s ${one}`, `${NUMW[m.n]} ${ord}s of a ${one}`];
}
// A number or a measure by itself. "Half", "a third" and "two thirds" are changes already, so the number is "one half", "one third",
// "number two thirds"; or say the two together ("two thirds of a cup"), which is quicker anyway.
const NUMBER_PHRASES = { 18: ['an eighth', 'one eighth'], 14: ['a quarter', 'one quarter', 'quarter'], 13: ['one third'], 12: ['one half'],
  23: ['number two thirds'], 34: ['three quarters'], 1: ['one'], 112: ['one and a half'], 2: ['two'], 3: ['three'] };
const CHANGE_PHRASES = {
  half: ['half', 'half it', 'halve it', 'halve', 'half of it'], third: ['a third', 'third', 'a third of it'],
  twothirds: ['two thirds', 'two thirds of it'], same: ['the same', 'same', 'as it is'],
  double: ['double', 'double it', 'twice'], triple: ['triple', 'triple it', 'three times'],
};
const SAY_PHRASES = { say: ['say it', 'say it again', 'read it'], equals: ['what it equals', 'what does it equal', 'say what it equals'] };
/** phrase -> what it presses: { kind: 'amount'|'number'|'unit'|'change'|'say', id }; 'amount' is a number and a measure. PURE. */
export function voiceButtons() {
  const out = {};
  for (const a of AMOUNTS) for (const p of amountPhrases(a)) out[p] = { kind: 'amount', id: a.id };
  for (const [id, ps] of Object.entries(NUMBER_PHRASES)) for (const p of ps) out[p] = { kind: 'number', id };
  for (const x of SPOONS) for (const p of NAMES[x.id]) out[p] = { kind: 'unit', id: x.id };
  for (const [id, ps] of Object.entries(CHANGE_PHRASES)) for (const p of ps) out[p] = { kind: 'change', id };
  for (const [id, ps] of Object.entries(SAY_PHRASES)) for (const p of ps) out[p] = { kind: 'say', id };
  return out;
}
/** What was heard, as a button, or null. "please" in front is let through. PURE. */
export function buttonFromSpeech(text) {
  const s = normalize(text).replace(/^please /, '');
  return voiceButtons()[s] || null;
}

// ---- the settings, as data -----------------------------------------------------------------------------------------------
export const KITCHEN_SETTINGS = [
  ...ownFields(),
  { key: 'showMl', label: 'Show milliliters too', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'Rounded to a tenth under 10 mL, to the nearest mL from 10 up.' },
  { key: 'sayAloud', label: 'Say the answer aloud', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No, only show it' },
  { key: 'listenForButtons', label: 'Press a button by saying its name', default: true, level: 'standard',
    onLabel: 'Yes ("double", "half a cup")', offLabel: 'No',
    note: 'Only when voice is on for you, and after a press here. While it listens, words said without the wake phrase go here, and videos and music '
      + 'beside it go quiet, as for any game that listens.' },
  { key: 'listenMs', label: 'Listen for button names for', kind: 'choice', default: LISTEN_DEFAULT_MS, level: 'standard',
    options: [{ value: 30000, label: '30 seconds after a press' }, { value: 60000, label: '1 minute after a press' },
      { value: 300000, label: '5 minutes after a press' }, { value: 0, label: 'As long as it shows' }],
    appliesWhen: (v) => !v || v.listenForButtons !== false },
];

// ---- the panel -----------------------------------------------------------------------------------------------------------
const STYLE_ID = 'kitchen-measures-style';
const STYLE = `.km{height:100%;overflow:auto;box-sizing:border-box;padding:10px 12px 16px;color:var(--text)}
.km h2,.km h3{font-size:1rem;margin:12px 0 6px}
.km-answer{font-size:1.2rem;line-height:1.4;margin:0 0 4px;padding:10px 12px;border-radius:10px;border:1px solid var(--see-none,var(--border,currentColor));background:var(--see-box,var(--surface,transparent))}
.km-answer p{margin:0}.km-answer .km-ml{font-size:.95rem;color:var(--text-muted,inherit);margin-top:4px}
.km-row{display:flex;flex-wrap:wrap;gap:6px}
.km button[aria-pressed="true"]{background:var(--link,#222);text-shadow:none;border-color:var(--link,#222);color:var(--on-link,var(--surface,#fff));font-weight:700}
.km-eq ul{margin:0;padding-left:1.2em}.km-eq li{margin:2px 0}
.km-hint{color:var(--text-muted,inherit);font-size:.9rem;margin:6px 0 0}`;

registerModule(
  { type: TYPE, title: 'Kitchen measures', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Halve, double or triple an amount in a recipe, and the fewest scoops that measure it with the spoons and cups you have.',
    settings: KITCHEN_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    let el = null, walk = null, offWalk = () => {}, offState = () => {}, listening = false, listenTimer = null, hidden = false, dead = false;
    const cfg = () => kitchenConfig(state?.get?.() || {});
    const say = (text) => { try { ctx.output?.say?.(text, { source: TYPE }); } catch (err) { console.error('kitchen_measures: say', err); } };
    const current = () => { const c = cfg(); return answerFor(c.pickAmount, c.pickChange, ownedMeasures(c)); };

    function frame() {
      const btn = (kind, id, label) => `<button type="button" class="n-btn" data-km-${kind}="${id}" aria-pressed="false">${esc(label)}</button>`;
      return `<div class="km" data-kitchen-measures>
        <section class="km-answer" aria-live="polite"><p data-km-said></p><p class="km-ml" data-km-ml></p></section>
        <h3 id="km-h-amt">How much the recipe says</h3>
        <div class="km-row" role="group" aria-label="The number">${NUMBERS.map((x) => btn('number', x.id, writeNum(x.n, x.d))).join('')}</div>
        <div class="km-row" role="group" aria-label="The measure" style="margin-top:6px">${SPOONS.map((x) => btn('unit', x.id, x.label)).join('')}</div>
        <h3 id="km-h-ch">Change it</h3>
        <div class="km-row" role="group" aria-labelledby="km-h-ch">${CHANGES.map((c) => btn('change', c.id, c.label)).join('')}</div>
        <div class="km-row" style="margin-top:10px"><button type="button" class="n-btn" data-km-say="say">Say it</button><button type="button" class="n-btn" data-km-say="equals">Say what it equals</button></div>
        <section class="km-eq"><h3 data-km-eq-head></h3><ul data-km-eq></ul><p class="km-hint" data-km-eq-hint></p></section></div>`;
    }
    // Only the words and the pressed marks change, in place, so a keyboard's focus and the switch's light stay put.
    function draw() {
      if (!el) return;
      const c = cfg(), ans = current();
      el.querySelector('[data-km-said]').textContent = ans.text;
      el.querySelector('[data-km-ml]').textContent = c.showMl ? `${toMl(ans.u).text[0].toUpperCase()}${toMl(ans.u).text.slice(1)}.` : '';
      for (const b of el.querySelectorAll('[data-km-change]')) b.setAttribute('aria-pressed', String(b.dataset.kmChange === c.pickChange));
      const a = AMOUNTS.find((x) => x.id === c.pickAmount);
      for (const b of el.querySelectorAll('[data-km-number]')) b.setAttribute('aria-pressed', String(b.dataset.kmNumber === a.num));
      for (const b of el.querySelectorAll('[data-km-unit]')) b.setAttribute('aria-pressed', String(b.dataset.kmUnit === a.unit));
      el.querySelector('[data-km-eq-head]').textContent = `What ${writeQty(a.n, a.d, a.unit)} equals`;
      el.querySelector('[data-km-eq]').innerHTML = equivalents(c.pickAmount, { ml: c.showMl }).map((r) => `<li data-km-row="${r.unit}">${esc(r.text)}</li>`).join('');
      el.querySelector('[data-km-eq-hint]').textContent = c.showMl
        ? 'US measures. Milliliters are rounded to a tenth under 10 mL, to the nearest mL from 10 up; 1 US cup is exactly 236.5882365 mL.'
        : 'US measures.';
    }
    function press(kind, id) {
      const c = cfg();
      if (kind === 'say') { say(id === 'equals' ? equalsWords(c.pickAmount, { ml: c.showMl }) : current().spoken); openListening(); return; }
      const was = AMOUNTS.find((x) => x.id === c.pickAmount);
      const patch = kind === 'change' ? { pickChange: id }
        : { pickAmount: kind === 'number' ? `${was.unit}${id}` : kind === 'unit' ? `${id}${was.num}` : id };
      state?.set?.(patch);
      draw();
      if (cfg().sayAloud) say(current().spoken);
      openListening();
    }
    function onClick(e) {
      const b = e.target?.closest?.('button');
      if (!b || !el?.contains(b)) return;
      if (b.dataset.kmNumber) press('number', b.dataset.kmNumber);
      else if (b.dataset.kmUnit) press('unit', b.dataset.kmUnit);
      else if (b.dataset.kmChange) press('change', b.dataset.kmChange);
      else if (b.dataset.kmSay) press('say', b.dataset.kmSay);
    }

    // ---- voice (town.js's pattern) ----
    function announce(open) {
      try {
        bus.publish(SPEECH_GRAMMAR_TOPIC, { source: TYPE, instanceId: ctx.instanceId || null, phase: 'buttons', open: !!open,
          words: open ? [...Object.keys(voiceButtons()), UNKNOWN_WORD] : [] });
      } catch { /* nobody listening */ }
    }
    const listenWanted = () => !dead && !hidden && cfg().listenForButtons;
    function openListening() {
      if (listenTimer) { clearTimeout(listenTimer); listenTimer = null; }
      if (!listenWanted()) { if (listening) { listening = false; announce(false); } return; }
      listening = true;
      announce(true);
      const ms = cfg().listenMs;
      if (ms > 0) listenTimer = setTimeout(() => { listenTimer = null; if (listening) { listening = false; announce(false); } }, ms);
    }
    /** Shown, or a setting changed: listening starts by itself only when somebody chose "as long as it shows". */
    function settleListening() {
      const always = cfg().listenMs === 0;
      if (listening ? !listenWanted() || (always && listenTimer) : listenWanted() && always) openListening();
    }
    function heard(r) {
      if (dead || !listening) return;
      const hit = buttonFromSpeech(r && typeof r === 'object' ? r.text : r);
      if (!hit) return;
      const b = el?.querySelector(`[data-km-${hit.kind}="${hit.id}"]`);
      if (b) b.click(); else press(hit.kind, hit.id);       // the labelled button itself, so the light follows it (an amount is two buttons)
    }

    return {
      init() {
        const doc = mount.ownerDocument;
        if (!doc.getElementById(STYLE_ID)) { const s = doc.createElement('style'); s.id = STYLE_ID; s.textContent = STYLE; doc.head.append(s); }
        mount.innerHTML = frame();
        el = mount.firstElementChild;
        el.addEventListener('click', onClick);
        walk = createControlWalk(el);
        offWalk = bindWalk(bus, TYPE, walk);
        bus.subscribe(`${TYPE}/next`, () => openListening());
        bus.subscribe(`${TYPE}/prev`, () => openListening());
        bus.subscribe(SPEECH_ANSWER_TOPIC, (r) => heard(r));
        const o = state?.subscribe?.(() => { draw(); settleListening(); });
        if (typeof o === 'function') offState = o;
        draw();
        settleListening();
      },
      onResize() { /* the layout is CSS; nothing to measure */ },
      onHide() {
        hidden = true; state?.flush?.();
        if (listenTimer) { clearTimeout(listenTimer); listenTimer = null; }
        if (listening) { listening = false; announce(false); }
      },
      onShow() { hidden = false; draw(); settleListening(); },
      destroy() {
        dead = true;
        if (listenTimer) { clearTimeout(listenTimer); listenTimer = null; }
        if (listening) { listening = false; announce(false); }
        try { offWalk(); } catch { /* gone */ }
        try { offState(); } catch { /* gone */ }
        try { walk?.destroy(); } catch { /* gone */ }
        el?.removeEventListener('click', onClick);
        el = null; walk = null;
      },
      __probe: () => ({ listening, said: el?.querySelector('[data-km-said]')?.textContent || '' }),
    };
  },
);
