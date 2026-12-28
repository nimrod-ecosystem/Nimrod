// modules/recipe_book.js -- THE RECIPE BOOK (type 'recipe_book'): keep recipes, make any amount of one, and cook it a step at a time.
//
// Mike, 2026-12-25: "if you could input the whole recipe and say, okay, but do like double or half or whatever"; "some sort of recipe
// book where you can just add different recipes that you find online, like any picture or screenshot that you put with the AI could,
// like, first of all, possibly rip out all the backstory"; "like a starting like introduction to cooking".
//
// CHECKED FIRST (register --find recipe / cook / ingredient, the module catalog, the repo): nothing kept a recipe. Kitchen measures
// changes ONE amount; its sums and words are shared (kitchen_units.js). The rest is the shared pieces: control_walk.js, ask_in_place.js,
// sort_filter.js's search, buttons.css, ctx.output.say, and this device's own AI (nimrod_ai.js deviceAI).
//
// *** NO AI IS NEEDED. *** Typing works, and "Pull out the recipe" reads a paste by its headings (recipe.js readRecipe) and leaves the
// story out. Somebody's own AI does it too, and is the only one that can read a photo; with none connected, "Copy the question for
// another AI" takes the same job anywhere. Whatever read it, it opens to be CHECKED before it is saved, with the photo beside it.
//
// WHERE THEY LIVE: on this device and in the person's Nimrod folder, never on our server (recipes_kept.js). This panel's saved row holds
// only which recipe was open and how many times it was making. A photo is sent to the person's own AI when they press that button, and is
// not kept.
//
// EVERY WAY IN: buttons in reading order for one switch, two, a keyboard or a finger; `select` on a field to type in goes into it.
// Nothing is timed. *** WHAT IF NOBODY ANSWERS? *** Nothing happens: the recipe stays where it is, on the step it was on.

import { registerModule } from '../module.js';
import { createControlWalk, bindWalk } from '../control_walk.js';
import { confirmInPlace } from '../ask_in_place.js';
import { searchBoxHTML, filterWith, ensureSortFilterCss } from '../sort_filter.js';
import { esc } from '../quiz_flow.js';
import { deviceAI } from '../nimrod_ai.js';
import { writeNum, ownFields, ownedMeasures } from '../kitchen_units.js';
import { ONE, isOne, readFactor, factorWords, factorToServe, servesNumber, scaleServes, scaleLine, scoopsFor, isHeading, readRecipe, cleanRecipe, writeRecipe, askWords, askForRecipe,
  spokenLine, safetyFor, SAFETY_SOURCE, SAFETY_BASICS, COOK_WORDS } from '../recipe.js';
import { createRecipesKept, RECIPE_KIND } from '../recipes_kept.js';
import { STARTERS, STARTER_NOTE } from '../recipes_starter.js';
import { pictureForAI } from '../picture_for_ai.js';
import { folderToWrite } from '../user_folders.js';

const TYPE = 'recipe_book';
export const RECIPE_SETTINGS = [
  { key: 'showStarters', label: 'Show the recipes that come with Nimrod', default: true, level: 'essential', onLabel: 'Yes', offLabel: 'No, only mine' },
  { key: 'showScoops', label: 'Say which spoons and cups to use', default: true, level: 'essential', onLabel: 'Yes', offLabel: 'No' },
  { key: 'showSafety', label: 'Show the food safety temperatures', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'No',
    note: 'From the U.S. Food and Drug Administration, for the meat, fish and eggs a recipe names.' },
  { key: 'sayStep', label: 'Read each step aloud as you go', default: true, level: 'standard', onLabel: 'Yes', offLabel: 'Only when I press Read it aloud' },
  ...ownFields().map((f) => ({ ...f, level: 'standard' })),
];
/** A panel's settings with every value a yes or no. PURE. */
export const recipeConfig = (s = {}) => Object.fromEntries(RECIPE_SETTINGS.map((f) => [f.key, typeof s?.[f.key] === 'boolean' ? s[f.key] : f.default]));

const QUICK = [{ n: 1, d: 2 }, ONE, { n: 2, d: 1 }, { n: 3, d: 1 }];
const same = (a, b) => a.n === b.n && a.d === b.d;
/** "4", "4 to 6 people": a number of people, not "1 loaf" or "12 cookies". PURE. */
export const servesPeople = (t) => /^(?:about\s+)?\d+(?:\s*(?:-|–|to)\s*\d+)?\s*(?:people|persons?|servings?|portions?|adults?)?$/i.test(String(t || '').trim());
const BLANK = { title: '', serves: '', time: '', from: '', ingredients: [], steps: [], notes: '' };

const STYLE_ID = 'recipe-book-style';
const STYLE = `.rb{height:100%;overflow:auto;box-sizing:border-box;padding:10px 12px 18px;color:var(--text);line-height:1.45}
.rb h2{font-size:1.35rem;margin:6px 0}.rb h3{font-size:1.05rem;margin:16px 0 6px}.rb p{margin:6px 0}
.rb-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0}
.rb-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(13rem,1fr));gap:8px;margin:8px 0}
.rb-list button{text-align:start}.rb-list small{display:block;font-weight:400;color:var(--text-muted,inherit)}
.rb [aria-pressed="true"]{background:var(--link,#222);text-shadow:none;border-color:var(--link,#222);color:var(--on-link,var(--surface,#fff));font-weight:700}
.rb-soft{color:var(--text-muted,inherit);font-size:.92rem}
.rb-ing{list-style:none;padding:0;margin:0}.rb-ing li{padding:6px 0;border-bottom:1px solid var(--border)}
.rb-ing li.is-head{font-weight:700;border:0;padding-top:12px}.rb-ing small{display:block;color:var(--text-muted,inherit)}
.rb-steps{padding-inline-start:1.8em;margin:0}.rb-steps li{padding:8px;border-radius:10px;border:2px solid transparent}
.rb-steps li[aria-current]{border-color:var(--accent,currentColor);background:var(--surface);font-size:1.15rem}
.rb-note{padding:8px 12px;border:1px solid var(--see-none,var(--border));border-radius:10px;background:var(--see-box,var(--surface))}
.rb-field{display:block;margin:10px 0}.rb-field span{display:block;font-weight:600}
.rb-field input,.rb-field textarea,.rb-num{font:inherit;color:inherit;box-sizing:border-box;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:var(--surface)}
.rb-field input,.rb-field textarea{width:100%}.rb-num{width:5em}
.rb-edit{display:flex;flex-wrap:wrap;gap:16px}.rb-edit>div{flex:1 1 18rem;min-width:0}
.rb img{max-width:100%;height:auto;border-radius:10px;border:1px solid var(--border)}
.rb a{color:inherit}`;

registerModule(
  { type: TYPE, title: 'Recipe book', core: 'new', dependsOn: 'none', importance: 'optional',
    description: 'Keep your recipes, make half, double or any amount of one, and cook it one step at a time.',
    aliases: ['cookbook', 'cooking', 'recipes', 'cook'], settings: RECIPE_SETTINGS },
  (ctx) => {
    const { mount, bus, state } = ctx;
    const doc = mount.ownerDocument;
    const kept = ctx.recipesKept || createRecipesKept();
    let el = null, walk = null, dead = false, asking = null;
    let offWalk = () => {}, offState = () => {};
    let mine = [], view = 'book', cur = null, times = ONE, step = -1, query = '', folder = 'none';
    let draft = null;          // { recipe, id, notes: [line], photo, was } while adding or changing one
    let photo = '';            // the picture chosen, as it would be sent
    let pasted = '';           // what is in the paste box, kept while the panel is open
    const cfg = () => recipeConfig(state?.get?.() || {});
    const say = (t) => { try { ctx.output?.say?.(t, { source: TYPE }); } catch (err) { console.error('recipe_book: say', err); } };
    const save = (patch) => { try { state?.set?.(patch); } catch { /* it is only where they were */ } };
    const $ = (s) => el?.querySelector(s);
    const btn = (act, label, more = '', cls = '') => `<button type="button" class="n-btn${cls}" data-rb="${act}"${more}>${esc(label)}</button>`;
    const go = ' is-go';
    function tell(t) { const p = $('[data-rb-tell]'); if (p) p.textContent = t; }
    const all = () => [...mine, ...STARTERS];
    const isStarter = (r) => String(r?.id).startsWith('starter:');

    // ---- drawing -------------------------------------------------------------------------------------------
    const card = (r) => `<button type="button" class="n-btn" data-rb="open" data-id="${esc(r.id)}">${esc(r.title)}<small>${esc([r.time, r.serves && (servesPeople(r.serves) ? `serves ${r.serves}` : `makes ${r.serves}`)].filter(Boolean).join(', '))}</small></button>`;
    function listHTML() {
      const find = (xs) => filterWith(xs, { query, text: (r) => `${r.title} ${r.ingredients.join(' ')}` });
      const own = find(mine), ours = cfg().showStarters ? find(STARTERS) : [];
      const none = query ? '<p>Nothing with that in it.</p>' : '';
      return `<h3>Your recipes</h3>${own.length ? `<div class="rb-list">${own.map(card).join('')}</div>` : mine.length ? none : '<p>None yet. Press “Add a recipe” to paste one, take a photo of one or type one in.</p>'}
        ${cfg().showStarters ? `<h3>To start with, easiest first</h3>${ours.length ? `<div class="rb-list">${ours.map(card).join('')}</div>` : none}<p class="rb-soft">${esc(STARTER_NOTE)}</p>` : ''}`;
    }
    const bookHTML = () => `<div class="rb-row">${btn('add', 'Add a recipe', '', go)}${btn('basics', 'New to cooking? Start here')}</div>
      ${searchBoxHTML({ attr: 'data-rb-q', label: 'Find a recipe', placeholder: 'Find a recipe or an ingredient', value: query })}
      <div data-rb-list>${listHTML()}</div>
      <p class="rb-soft">${folder === 'ready' ? 'Your recipes are kept on this device and in your Nimrod folder, under Recipes.' : folder === 'locked'
    ? 'Your recipes are kept on this device. Your Nimrod folder has to be opened again before this can read it.' : 'Your recipes are kept on this device.'} They are not sent to the Nimrod site.</p>
      ${folder === 'locked' ? `<div class="rb-row">${btn('folder', 'Open my Nimrod folder')}</div>` : ''}`;
    const sourceHTML = `<p class="rb-soft">Temperatures: <a href="${SAFETY_SOURCE.url}" target="_blank" rel="noopener">${esc(SAFETY_SOURCE.name)}</a>, read ${SAFETY_SOURCE.opened}.</p>`;
    const basicsHTML = () => `<div class="rb-row">${btn('book', '◀ All recipes')}</div><h2>New to cooking? Start here</h2>
      <ol><li>Pick one of the first recipes. They are in order, easiest first.</li><li>Read all of it before you start.</li><li>Put everything it needs on the counter.</li><li>Do one step at a time. Stay in the kitchen while the stove is on.</li></ol>
      <h3>Keep the food safe</h3><ul>${SAFETY_BASICS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${sourceHTML}
      <h3>What the words mean</h3><dl>${COOK_WORDS.map(([w, t]) => `<dt><b>${esc(w)}</b></dt><dd>${esc(t)}</dd>`).join('')}</dl>`;

    function ingredientsHTML() {
      const c = cfg(), own = c.showScoops ? ownedMeasures(c) : [];
      return cur.ingredients.map((l) => {
        if (isHeading(l)) return `<li class="is-head">${esc(l)}</li>`;
        const s = scaleLine(l, times), scoop = scoopsFor(l, times, own);
        const under = [scoop && `Measure ${scoop}.`, !isOne(times) && s.none && 'No amount given.', s.check && 'Check this one: a number in it is as the recipe has it.'].filter(Boolean).join(' ');
        return `<li>${s.amount ? `<b>${esc(s.amount)}</b>${/^[,;.)]/.test(s.rest) ? '' : ' '}` : ''}${esc(s.rest)}${under ? `<small>${esc(under)}</small>` : ''}</li>`;
      }).join('');
    }
    const servesHTML = () => [cur.serves && `${servesPeople(cur.serves) ? 'Serves' : 'Makes'} ${scaleServes(cur.serves, times)}`, cur.time].filter(Boolean).map((x) => esc(x[0].toUpperCase() + x.slice(1))).join('. ');
    const scaleNote = () => (isOne(times) ? '' : 'Amounts written inside the steps, the pan and the cooking time are still for the recipe as written. A bigger batch often needs a bigger pan and longer.');
    const fromHTML = () => {
      if (!cur.from && !cur.url) return '';
      const url = cur.url || (/^https:\/\/\S+$/.test(cur.from) ? cur.from : '');
      const name = esc(cur.from || url);
      return `<p class="rb-soft">From ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${name}</a>` : name}.${cur.changed ? ` ${esc(cur.changed)}` : ''}</p>`;
    };
    function recipeHTML() {
      const c = cfg(), people = servesPeople(cur.serves);
      return `<div class="rb-row">${btn('book', '◀ All recipes')}</div><h2>${esc(cur.title)}</h2><p data-rb-serves>${servesHTML()}</p>
        <h3>How much to make</h3><div class="rb-row" role="group" aria-label="How much to make">${QUICK.map((f) => btn('times', factorWords(f), ` data-n="${f.n}" data-d="${f.d}" aria-pressed="false"`)).join('')}</div>
        <div class="rb-row"><label>Any amount: <input class="rb-num" data-rb-times inputmode="decimal" autocomplete="off" maxlength="12"> times</label>${people ? `<label>or for <input class="rb-num" data-rb-people inputmode="numeric" autocomplete="off" maxlength="6"> people</label>` : ''}${btn('apply', 'Change it')}</div>
        <h3>Ingredients</h3><ul class="rb-ing" data-rb-ing>${ingredientsHTML()}</ul><p class="rb-soft" data-rb-note>${scaleNote()}</p>
        <div class="rb-row">${btn('sayIngredients', 'Read the ingredients aloud')}</div>
        ${c.showSafety ? `<h3>Keep it safe</h3><ul>${safetyFor(cur).map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>${sourceHTML}` : ''}
        ${cur.steps.length ? `<h3>Steps</h3><div class="rb-row">${btn('stepPrev', '◀ Back')}${btn('stepNext', 'Start cooking', '', go)}${btn('sayStep', 'Read it aloud')}</div>
        <ol class="rb-steps" data-rb-steps>${cur.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
        ${cur.notes ? `<h3>Notes</h3><p style="white-space:pre-line">${esc(cur.notes)}</p>` : ''}${fromHTML()}
        <div class="rb-row">${btn('copy', 'Copy the recipe')}${isStarter(cur) ? btn('edit', 'Make my own copy') : `${btn('edit', 'Change the recipe')}${btn('delete', 'Delete the recipe')}`}</div>`;
    }
    const field = (key, label, value, more = '') => `<label class="rb-field"><span>${esc(label)}</span><input data-rb-f="${key}" value="${esc(value)}" ${more}></label>`;
    const area = (key, label, value, rows, more = '') => `<label class="rb-field"><span>${esc(label)}</span><textarea data-rb-f="${key}" rows="${rows}" ${more}>${esc(value)}</textarea></label>`;
    function addHTML() {
      const ai = deviceAI(ctx), sees = typeof ai.pictureModel === 'function';
      const cost = sees ? '' : ' (a paid call to Claude)';
      return `<div class="rb-row">${btn('book', '◀ All recipes')}</div><h2>Add a recipe</h2>
        <label class="rb-field"><span>Paste the whole page, or type the recipe</span><textarea data-rb-paste rows="8" placeholder="Paste it here. The story and the ads get left out.">${esc(pasted)}</textarea></label>
        <div class="rb-row">${btn('pull', 'Pull out the recipe', '', go)}${btn('askText', asking ? 'Stop asking' : `Ask my AI to pull it out${cost}`)}</div>
        <h3>From a photo or a screenshot</h3>
        <div class="rb-row">${btn('pick', photo ? 'Choose another photo' : 'Choose a photo')}${photo ? `${btn('askPhoto', asking ? 'Stop asking' : 'Ask my AI to read it', '', go)}${btn('dropPhoto', 'Take the photo away')}` : ''}</div>
        <input type="file" accept="image/*" data-rb-file hidden>
        ${photo ? `<img src="${photo}" alt="The photo you chose" style="max-height:18rem">` : ''}
        <p class="rb-soft">${sees ? `The photo goes to your own AI, at ${esc(ai.settings?.().baseUrl || 'the address you gave')}, when you press the button. This does not keep it.`
    : 'Claude, on this account, can only be sent words from here. For a photo, use the next button.'}</p>
        <h3>No AI connected here?</h3>
        <p>Copy the question, give it to any AI together with the photo or the page, and paste its answer in the box above.</p>
        <div class="rb-row">${btn('copyAsk', 'Copy the question for another AI')}${btn('blank', 'Type it in part by part')}</div>`;
    }
    function editHTML() {
      const r = draft.recipe;
      return `<h2>${draft.id ? 'Change the recipe' : 'Check it, then save it'}</h2>${draft.notes.length ? `<div class="rb-note" role="status">${draft.notes.map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
        <div class="rb-edit"><div>${field('title', 'Name', r.title, 'maxlength="100"')}${field('serves', 'How many it serves', r.serves, 'maxlength="60" placeholder="4"')}${field('time', 'How long it takes', r.time, 'maxlength="60"')}
        ${area('ingredients', 'Ingredients, one on each line', r.ingredients.join('\n'), 10)}${area('steps', 'Steps, one on each line', r.steps.join('\n'), 10)}${area('notes', 'Notes', r.notes, 3)}
        ${field('from', 'Where it is from', r.from, 'maxlength="200"')}
        <div class="rb-row">${btn('save', 'Save', '', go)}${btn('cancel', 'Do not save')}</div></div>
        ${draft.photo ? `<div><p><b>Check each amount against the photo.</b> An AI can misread a number.</p><img src="${draft.photo}" alt="The photo the recipe came from"></div>` : ''}</div>`;
    }
    const VIEWS = { book: bookHTML, basics: basicsHTML, recipe: recipeHTML, add: addHTML, edit: editHTML };
    function show(v, { top = true } = {}) {
      if (dead || !el) return;
      view = v;
      el.innerHTML = `<p data-rb-tell role="status" aria-live="polite"></p>${VIEWS[v]()}`;
      if (v === 'recipe') { markTimes(); markStep(); }
      if (top) { el.scrollTop = 0; walk?.clear(); }
    }

    // ---- one recipe -----------------------------------------------------------------------------------------
    function markTimes() {
      for (const b of el.querySelectorAll('[data-rb="times"]')) b.setAttribute('aria-pressed', String(same(times, { n: Number(b.dataset.n), d: Number(b.dataset.d) })));
      const t = $('[data-rb-times]'), p = $('[data-rb-people]'), have = servesNumber(cur.serves);
      if (t) t.value = times.d > 16 ? String(Math.round((1000 * times.n) / times.d) / 1000) : `${Math.floor(times.n / times.d) || ''}${times.n % times.d ? `${times.n > times.d ? ' ' : ''}${times.n % times.d}/${times.d}` : ''}`;
      if (p && have) { const x = (have.n * times.n) / (have.d * times.d); p.value = String(Math.round(x * 10) / 10); }
      for (const f of [t, p]) if (f) f.dataset.was = f.value;
    }
    function setTimes(f) {
      times = f;
      save({ lastTimes: `${f.n}/${f.d}` });
      $('[data-rb-ing]').innerHTML = ingredientsHTML();
      $('[data-rb-serves]').innerHTML = servesHTML();
      $('[data-rb-note]').textContent = scaleNote();
      markTimes();
      tell(isOne(f) ? 'The recipe as written.' : `${factorWords(f)}. The ingredients are changed.`);
    }
    /** The two fields: whichever was typed in is the one that counts. */
    function applyTyped() {
      const t = $('[data-rb-times]'), p = $('[data-rb-people]');
      if (p && p.value !== p.dataset.was) {
        const f = factorToServe(cur.serves, p.value);
        if (f) setTimes(f); else tell('Type how many people as a number, such as 6.');
        return;
      }
      const f = readFactor(t.value);
      if (f) setTimes(f); else tell('Type a number, such as 2, 1.5 or 2/3.');
    }
    function markStep() {
      const items = [...(($('[data-rb-steps]') || {}).children || [])];
      items.forEach((li, i) => { if (i === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
      const next = $('[data-rb="stepNext"]'), back = $('[data-rb="stepPrev"]');
      if (next) next.textContent = step < 0 ? 'Start cooking' : step >= items.length - 1 ? 'Finish' : 'Next step ▶';
      if (back) back.disabled = step < 0;
      return items[step] || null;
    }
    const stepWords = () => `Step ${step + 1} of ${cur.steps.length}. ${spokenLine(cur.steps[step])}`;
    function goStep(to) {
      const last = cur.steps.length - 1;
      step = to > last ? -1 : Math.max(-1, to);
      const li = markStep();
      try { li?.scrollIntoView({ block: 'nearest' }); } catch { /* an old browser */ }
      if (to > last) { tell('That was the last step.'); if (cfg().sayStep) say('That was the last step.'); return; }
      tell(step < 0 ? '' : `Step ${step + 1} of ${cur.steps.length}`);
      if (step >= 0 && cfg().sayStep) say(stepWords());
    }
    function openRecipe(id, { keepTimes = false } = {}) {
      const r = all().find((x) => x.id === id);
      if (!r) return false;
      cur = r; step = -1;
      if (!keepTimes) times = ONE;
      save({ lastOpen: r.id, lastTimes: `${times.n}/${times.d}` });
      show('recipe');
      return true;
    }
    async function copy(text, done) {
      try { await navigator.clipboard.writeText(text); tell(done); } catch { tell('This browser would not let it be copied.'); }
    }

    // ---- adding one ------------------------------------------------------------------------------------------
    function review(recipe, notes = [], { id = null, pic = '' } = {}) {
      draft = { recipe, notes, id, photo: pic, was: '' };
      show('edit');
      draft.was = JSON.stringify(formRecipe());
    }
    function formRecipe() {
      const v = (k) => $(`[data-rb-f="${k}"]`)?.value ?? '';
      return cleanRecipe({ title: v('title'), serves: v('serves'), time: v('time'), from: v('from'), ingredients: v('ingredients'), steps: v('steps'), notes: v('notes') });
    }
    const missing = (r) => [!r.ingredients.length && 'No ingredients were found. Add them, or go back and paste more of the page.', !r.steps.length && 'No steps were found. Add them, or go back and paste more of the page.'].filter(Boolean);
    function pull() {
      pasted = $('[data-rb-paste]').value;
      if (!pasted.trim()) { tell('Paste or type the recipe first.'); return; }
      const { recipe, left, guessed } = readRecipe(pasted);
      if (!recipe) { tell('No recipe was found in that. Look for the part with the ingredients and paste that, or press “Type it in part by part”.'); return; }
      review(recipe, [left ? `${left} ${left === 1 ? 'line was' : 'lines were'} left out. Check that nothing you need is missing.` : '',
        guessed ? 'There was no “Ingredients” heading, so this is a best guess at which lines are ingredients.' : '', ...missing(recipe)].filter(Boolean));
    }
    async function ask(image) {
      if (asking) { asking.abort(); return; }
      if ($('[data-rb-paste]')) pasted = $('[data-rb-paste]').value;
      if (!image && !pasted.trim()) { tell('Paste or type the recipe first.'); return; }
      const me = asking = new AbortController(), pic = image ? photo : '', text = image ? '' : pasted;
      show('add', { top: false });
      tell('Asking your AI. An AI on your own computer can take several minutes.');
      let r;
      try { r = await askForRecipe(deviceAI(ctx), { text, image: pic, signal: me.signal }); }
      catch (err) { console.error('recipe book: ask', err); r = { ok: false, reason: 'That did not work.' }; }
      asking = null;
      if (dead) return;
      const here = view === 'add';
      if (!r.ok) {
        if (here) { pasted = $('[data-rb-paste]').value; show('add', { top: false }); }
        tell(r.cancelled ? 'Stopped.' : `${r.reason} You can copy the question for another AI instead.`);
        return;
      }
      // Somebody who went on to something else is not pulled away from it: the answer waits in the box.
      if (!here) { pasted = writeRecipe(r.recipe); tell('Your AI has answered. Its recipe is under “Add a recipe”.'); return; }
      review(r.recipe, [r.cut ? 'The answer was cut short, so the end of the recipe may be missing.' : '',
        r.check.length ? `Check these. They have a number that is not in what you pasted: ${r.check.slice(0, 5).join('; ')}` : '', ...missing(r.recipe)].filter(Boolean), { pic });
    }
    async function usePhoto(file) {
      if (!file) return;
      if ($('[data-rb-paste]')) pasted = $('[data-rb-paste]').value;
      const p = await (ctx.pictureForAI || pictureForAI)(file);
      if (dead || view !== 'add') return;
      if (!p.ok) { tell(p.reason); return; }
      photo = p.url;
      show('add', { top: false });
      tell('The photo is ready. Press “Ask my AI to read it”.');
    }
    async function saveDraft() {
      const r = formRecipe();
      if (!r.ingredients.length && !r.steps.length) { tell('Put in some ingredients or steps first.'); return; }
      const d = draft;
      let out;
      try { out = await kept.save({ ...r, id: d.id || undefined }); } catch (err) { tell(err.message); return; }
      if (dead) return;
      mine = await kept.list();
      draft = null; photo = ''; pasted = '';
      openRecipe(out.recipe.id);
      if (out.folder !== 'no-folder') folder = out.folder === 'saved' ? 'ready' : folder;
      tell(out.folder === 'saved' ? 'Saved on this device and in your Nimrod folder.' : out.folder === 'no-folder' ? 'Saved on this device.' : 'Saved on this device. It could not be written to your Nimrod folder.');
    }
    async function readFolder() {
      const f = await kept.readFolder();
      folder = f.source === 'none' ? 'none' : f.read ? 'ready' : 'locked';
      mine = await kept.list();
    }

    // ---- presses ----------------------------------------------------------------------------------------------
    const ACTS = {
      book: () => { if ($('[data-rb-paste]')) pasted = $('[data-rb-paste]').value; save({ lastOpen: '' }); show('book'); },
      add: () => show('add'), basics: () => show('basics'),
      open: (b) => openRecipe(b.dataset.id),
      folder: async () => { await folderToWrite(RECIPE_KIND); await readFolder(); show('book'); tell(folder === 'ready' ? 'Your Nimrod folder is open.' : 'Your Nimrod folder could not be opened.'); },
      times: (b) => setTimes({ n: Number(b.dataset.n), d: Number(b.dataset.d) }), apply: applyTyped,
      stepNext: () => goStep(step + 1), stepPrev: () => goStep(step - 1),
      sayStep: () => (step < 0 ? say(cur.steps.map((s, i) => `Step ${i + 1}. ${spokenLine(s)}`).join(' ')) : say(stepWords())),
      sayIngredients: () => say(cur.ingredients.map((l) => spokenLine(scaleLine(l, times).text)).join('. ')),
      copy: () => copy(writeRecipe(cur, times), 'Copied.'),
      edit: () => review({ ...cur }, isStarter(cur) ? ['This will be your own copy. The one that came with Nimrod stays as it is.'] : [], { id: isStarter(cur) ? null : cur.id }),
      delete: async (b) => {
        if (!await confirmInPlace(b, { lines: [`Delete “${cur.title}”? It goes from this device and from your Nimrod folder, and cannot be brought back.`], yes: 'Delete it', no: 'Keep it' }) || dead) return;
        const r = await kept.remove(cur.id);
        mine = await kept.list();
        if (r.ok) { save({ lastOpen: '' }); show('book'); }
        tell(r.ok ? 'Deleted.' : 'It could not be deleted.');
      },
      pull, askText: () => ask(false), askPhoto: () => ask(true),
      pick: () => $('[data-rb-file]').click(), dropPhoto: () => { pasted = $('[data-rb-paste]').value; photo = ''; show('add', { top: false }); },
      copyAsk: () => { pasted = $('[data-rb-paste]').value; return copy(askWords(pasted.trim()), pasted.trim() ? 'Copied, with what you pasted. Give it to any AI, then put its answer in the box in place of the page.' : 'Copied. Give it to any AI with the photo, then paste its answer in the box above.'); },
      blank: () => review({ ...BLANK }),
      save: saveDraft,
      cancel: async (b) => {
        const d = draft;
        if (JSON.stringify(formRecipe()) !== d.was && !await confirmInPlace(b, { lines: ['Leave without saving what you changed?'], yes: 'Leave', no: 'Stay' })) return;
        if (dead) return;
        draft = null;
        if (d.id) openRecipe(d.id, { keepTimes: true }); else show('add');
      },
    };
    function onClick(e) {
      const b = e.target?.closest?.('[data-rb]');
      if (!b || !el?.contains(b) || b.disabled) return;
      Promise.resolve(ACTS[b.dataset.rb]?.(b)).catch((err) => { console.error('recipe book', err); tell('That did not work.'); });
    }
    function onInput(e) {
      if (!e.target?.matches?.('[data-rb-q]')) return;
      query = e.target.value;
      $('[data-rb-list]').innerHTML = listHTML();
    }
    function onKey(e) { if (e.key === 'Enter' && e.target?.matches?.('.rb-num')) { e.preventDefault(); applyTyped(); } }
    function onChange(e) { if (e.target?.matches?.('[data-rb-file]')) usePhoto(e.target.files?.[0]); }
    // A screenshot pasted into the box is a photo, not words.
    function onPaste(e) {
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
      if (f && view === 'add') { e.preventDefault(); usePhoto(f); }
    }

    return {
      async init() {
        ensureSortFilterCss(doc);
        if (!doc.getElementById(STYLE_ID)) { const s = doc.createElement('style'); s.id = STYLE_ID; s.textContent = STYLE; doc.head.append(s); }
        el = doc.createElement('div');
        el.className = 'rb'; el.dataset.recipeBook = '';
        mount.replaceChildren(el);
        el.addEventListener('click', onClick);
        el.addEventListener('input', onInput);
        el.addEventListener('keydown', onKey);
        el.addEventListener('change', onChange);
        el.addEventListener('paste', onPaste);
        walk = createControlWalk(el);
        offWalk = bindWalk(bus, TYPE, walk);
        let shown = JSON.stringify(cfg());
        // Only a changed SETTING redraws, and never while somebody is typing one in.
        const o = state?.subscribe?.(() => { const n = JSON.stringify(cfg()); if (n === shown) return; shown = n; if (view === 'book' || view === 'recipe') show(view, { top: false }); });
        if (typeof o === 'function') offState = o;
        show('book');
        await readFolder();
        if (dead || view !== 'book') return;
        const s = state?.get?.() || {};
        const f = readFactor(s.lastTimes);
        if (s.lastOpen && all().some((r) => r.id === s.lastOpen)) { times = f || ONE; openRecipe(s.lastOpen, { keepTimes: true }); } else show('book', { top: false });
      },
      onResize() { /* the layout is CSS */ },
      onHide() { state?.flush?.(); },
      onShow() { /* as it was left */ },
      destroy() {
        dead = true;
        asking?.abort();
        try { offWalk(); } catch { /* gone */ }
        try { offState(); } catch { /* gone */ }
        try { walk?.destroy(); } catch { /* gone */ }
        el?.remove();
        el = null; walk = null;
      },
      __probe: () => ({ view, times, step, title: cur?.title || '', mine: mine.length, folder, asking: !!asking }),
    };
  },
);
