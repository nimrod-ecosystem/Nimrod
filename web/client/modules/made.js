// modules/made.js — SOMETHING YOU BUILT IN THE MODULE MAKER, AS A MODULE OF ITS OWN (row 2.878, beta).
//
// Mike, 2026-12-27: "not even just a video game maker. Maybe it's a module maker."
//
// ONE MODULE FOR ALL OF THEM, and which one is a setting. FOR a module each: every one would have its own name in the list of modules. AGAINST, and it won: that list is the site's own,
// in files, and one that somebody made is theirs, on their login. The panel is called what they called it (`titleNow`).
//
// IT STARTS BY ITSELF: a wall that goes by the time of day is no use until somebody presses Play. It waits only when it can flash fast (flash_warning.js): then it is still, with a Play
// button, until somebody says to play it. Out of sight it stops, and starts over when it is back.
//
// Playing it is maker_play.js and maker_view.js, the Module Maker's own. Nothing here can change it, and nothing that happens in it is kept.
import { registerModule, getManifest } from '../module.js';
import { bindWalk } from '../control_walk.js';
import { createWalkLight, walkLightFields, WALK_LIGHT_DEFAULTS } from '../walk_light.js';
import { createMarkedButtons, PANEL_BUTTONS_FIELD } from '../panel_buttons.js';
import { flashLimit } from '../flash_limit.js';
import { reducedMotionOf } from '../game_kit.js';
import { escapeHtml as esc } from '../card_face.js';
import { SHARED_KEY } from '../brick_models.js';
import { skyFrom } from '../sky.js';
import { allPortsOf, SET } from '../wires.js';
import { namedEnds } from '../ports.js';
import { musicFor, createWaiting } from '../maker_music.js';
import { SHARED_KEY as SOUNDS } from '../sound_names.js';
import { ROW, createProject } from '../maker_project.js';
import { MADE, readMade, listMade, toldApart, forPanel, createMadeRows } from '../maker_made.js';
import { btn, lackLine, putStyle, createPlaying, SPEAK_FIELD } from '../maker_play.js';
import { mountMakerView } from '../maker_view.js';
import { createMaker } from '../world_things.js';
import { newWords } from '../browser_translate.js';

const TYPE = 'made';
const PLAIN = 'What somebody built for this panel can’t be reached right now.';
// ON A DASHBOARD SOMEBODY SHARES WITH YOU (Mike, 2026-12-31: yes, say that it is custom, and have a lock for children). It asks once for each thing, on each device, before it shows.
// What is in it is words, things, and wires, never code (maker_project.js readProject). Even so it is given none of the other panels here, so a wire of its own can't work somebody's
// lamp or call. The lock is the server's (made_modules.py): turned off, the thing is not sent at all.
const SEEN = 'nimrod.othersBuilt.ok', okayed = () => { try { return JSON.parse(globalThis.localStorage?.getItem(SEEN) || '[]'); } catch { return []; } };
const HOW = 'Nothing is saved as a module yet. Open the Module Maker, press Projects, and press Save it as a module.';

registerModule({ type: TYPE, title: 'Something you made', core: 'new', dependsOn: 'local', importance: 'optional', settings: [
  { key: 'what', label: 'Which one', kind: 'choice', default: '', level: 'standard', emptyLabel: 'None yet', liveChoices: true, keepWithPanel: true, options: [{ value: '', label: 'None yet' }],        // the panel's own: shared, a pick on one was every panel's, and a new one opened on it
    note: 'What you saved as a module in the Module Maker, under Projects.' }, SPEAK_FIELD,
  { key: 'music', label: 'Its music', kind: 'choice', default: 'pressed', level: 'standard', options: [{ value: 'pressed', label: 'Once somebody presses something in it' }, { value: 'always', label: 'Also when it starts by itself' }, { value: 'off', label: 'Off' }] }, PANEL_BUTTONS_FIELD, ...walkLightFields()],
  description: 'Something you built in the Module Maker, on its own. It starts by itself, and you can walk around in it.' }, (ctx) => {
  const { mount, bus, state } = ctx, doc = mount.ownerDocument, root = ctx.rootBus || bus;
  const rowOf = (k, opts) => { try { return ctx.makeState?.(k, opts) || null; } catch { return null; } };
  // Saved again in the Module Maker, which has a handle of its own on this row: only one that polls hears that (state.js), and it is what turns the push on. The push tells it at once.
  // 15 seconds is for when the push is down: the row can be two megabytes, so not every second and a half, and nobody waits half a minute. A guess.
  // Somebody a dashboard is shared with is not given what is on the owner's login, and theirs is not for this dashboard: a pick of theirs would be missing for the owner.
  const shared = () => { try { return ctx.sharedHere?.() === true; } catch { return false; } };
  let theirs = null, theirsSaid = '', theirsOk = false;        // what somebody else built, for this panel: { id, module, by }
  const kept = rowOf(ROW, { pollMs: 15000 }), all = createMadeRows({ here: kept, openLogin: (o) => (shared() ? null : ctx.makeMadeRow?.(o)) }), listed = () => (shared() ? [] : toldApart(listMade(all.get()).filter((m) => m.ok))), bricks = rowOf(SHARED_KEY), read = (r) => { try { return r?.get?.() || {}; } catch { return {}; } };
  let el = null, offs = [], light = null, cfg = { speak: true, music: 'pressed', ...WALK_LIGHT_DEFAULTS }, what = '', made = null, text = '', project = null, view = null, hand = null, offPlay = null, said = '', dead = false, away = false, asked = false, sure = false, touched = false;        // touched: somebody pressed something in it since it was last put up.   asked: what is kept has come, or could not. sure: it came

  const waiting = createWaiting(() => cfg.music === 'always' || (touched && cfg.music !== 'off')), touch = () => { touched = true; if (cfg.music !== 'off') waiting.press(); };
  const say = (t) => { said = t; const p = el?.querySelector('[data-said]'); if (p && newWords(p, t)) p.textContent = t; };
  const still = reducedMotionOf(ctx);
  function close() {
    offPlay?.(); offPlay = null; hand?.end(); hand = null; view?.destroy(); view = null; project?.destroy(); project = null; said = '';
  }
  /** The one that was chosen, ready to play. It is given a row that only answers: nothing that happens while it plays can be written over what was saved. */
  function open() {
    close();
    if (!made) return;
    const mine = forPanel(made);
    project = createProject({ state: { get: () => ({ project: mine }) }, rootBus: root, apart: mine.id, brickRow: () => read(bricks),
      panels: () => { if (shared()) return []; try { return (ctx.screenPanels?.() || []).filter((x) => x.id !== ctx.instanceId); } catch { return []; } },
      portsOfPanel: (type, id) => namedEnds(root, id, allPortsOf(type, getManifest(type)).filter((p) => !p.id.startsWith(SET))), titleOf: (type) => getManifest(type)?.title || type,
      clock: () => new Date(ctx.clock?.now ? ctx.clock.now() : Date.now()), lessMotion: still, flashLimit: () => flashLimit(ctx), makeMusic: musicFor(ctx, () => rowOf(SOUNDS), waiting) });
    hand = createPlaying({ ctx, project, root, el, view: () => view, light: () => light, bars, say, speaks: () => cfg.speak, name: `made:${made.id}` });
    offPlay = project.subscribe((w) => { if (w !== 'now') bars(); });
  }
  function bars() {
    if (!el) return;
    const playing = !!project?.playing(), had = doc.activeElement?.closest?.('[data-act]'), key = had && el.contains(had) ? had.dataset.act : null, lit = light?.current()?.dataset?.act;
    const asking = hand?.settle() || '', stage = el.querySelector('.mk-stage'), top = el.querySelector('.mk-top');
    hand?.fresh();
    stage.hidden = !playing; el.querySelector('.mk-main').dataset.list = playing ? '' : '1';
    if (playing && !view) {
      const row = () => project.thingRow(), maker = createMaker({ row, sky: () => { const { time, weather } = skyFrom(null, { now: Date.now() }); return { time, weather }; }, later: () => view?.refresh() });
      view = mountMakerView(stage, { project, maker, row, still, onSay: (t) => hand.say(t), onAsk: (...a) => hand.ask(...a), ...(ctx.makerIO || {}) });
    } else if (!playing && view) { view.destroy(); view = null; }
    top.innerHTML = playing ? '' : made ? `<h2>${esc(made.name)}</h2><div class="mk-row">${btn('play', '▶ Play', ' is-go')}</div>` : choose(); top.hidden = playing; top.style.maxHeight = playing ? '' : '100cqh';
    el.querySelector('.mk-bottom').innerHTML = playing ? asking || `${hand.moves()}<p role="status" data-said>${esc(said || project.get().story || '')}</p>${lackLine(project)}` : '';
    hand?.bar();
    if (key) (el.querySelector(`[data-act="${CSS.escape(key)}"]`) || el.querySelector('[data-act]'))?.focus({ preventScroll: true });
    if (lit && !el.contains(light.current())) light.restart();
  }
  function choose() {
    if (shared()) {
      if (theirsSaid === 'off' && kidAsk) return `<h2>Something somebody built</h2><p role="status">Things other people built are turned off here. ${kidAsk.length ? `Ask ${esc(kidAsk.join(' or '))} to turn them on.` : 'Ask a grown-up who looks after your login.'}</p><div class="mk-row">${btn('again', 'Look again')}</div>`;
      if (theirsSaid === 'off') return `<h2>Something somebody built</h2><p role="status">Things other people built are turned off on this login.</p><div class="mk-row">${btn('others:on', 'Allow them')}</div>${sayOff()}`;
      if (theirsSaid) return `<h2>Something somebody built</h2><p role="status">${esc(theirsSaid)}</p><div class="mk-row">${btn('again', 'Try again')}</div>${sayOff()}`;
      if (!theirs) return '<p role="status">One moment.</p>';
      return `<h2>${esc(theirsName())}</h2><p role="status">${esc(theirs.by || 'Somebody')} built this. It did not come with Nimrod, and Nimrod has not checked it.</p>`
        + `<div class="mk-row">${btn('okay', 'Show it', ' is-go')}${btn('others:off', 'Never show things other people built')}</div>${sayOff()}`;
    }
    const those = listed();
    if (!asked && !those.length) return '<p role="status">One moment.</p>';
    return `<h2>Something you made</h2><p>${what ? (sure ? 'That one is not here any more. ' : 'The one you chose can’t be reached right now. ') : ''}${those.length ? 'Which one?' : HOW}</p><div class="mk-row">${those.map((m) => btn(`pick:${m.id}`, m.label)).join('')}</div>`;
  }
  let offSaid = '', kidAsk = null;      // kidAsk: on a kid's login, who can turn them on (the server checks it). Null: this login can
  async function whoCan() { try { const m = await ctx.othersBuilt.may?.(); kidAsk = m?.kid ? (Array.isArray(m.ask) ? m.ask : []) : null; } catch { /* the button is offered, and the site says no */ } }
  const sayOff = () => (offSaid ? `<p role="alert">${esc(offSaid)}</p>` : ''), theirsName = () => readMade({ [MADE + theirs.id]: theirs.module }, theirs.id)?.name || 'Something somebody built', seenAs = () => `${theirs.id}:${theirs.by}`;
  async function fetchTheirs() {
    theirs = null; theirsSaid = ''; bars();
    try { theirs = await ctx.othersBuilt.shown(); theirsSaid = readMade({ [MADE + theirs.id]: theirs.module }, theirs.id) ? '' : 'This was built with a newer Nimrod, or it is broken. Reload the page and try again.'; }
    catch (err) { theirs = null; theirsSaid = err?.status === 403 ? 'off' : err?.status === 409 ? 'Somebody built what goes here, and it isn’t shared with you. They can turn that on in Set things up for me, on your card.' : err?.status === 404 ? 'Nothing is chosen for this panel yet.' : PLAIN; }
    if (theirsSaid === 'off') await whoCan();
    if (dead) return;
    theirsOk = !!theirs && !theirsSaid && okayed().includes(seenAs()); look();
  }
  async function others(on) {
    offSaid = '';
    try { await ctx.othersBuilt.show(on); } catch (err) { offSaid = err?.status === 403 ? 'This screen can’t change that. Sign in on your own phone or computer.' : 'That did not work just now. Try again in a little while.'; bars(); return; }
    if (dead) return; if (on) fetchTheirs(); else { theirs = null; theirsOk = false; theirsSaid = 'off'; await whoCan(); if (!dead) look(); }
  }
  /** What was chosen, or what is kept, has changed. The same one as before goes on as it is. */
  function look() {
    if (dead || !el) return;
    const got = shared() ? (theirsOk && theirs ? readMade({ [MADE + theirs.id]: theirs.module }, theirs.id) : null) : what ? readMade(all.get(), what) : null, now = got ? JSON.stringify(got.project) : '';
    if (got) sure = true;
    if (got && now === text) return;
    if (!got && !made) { bars(); return; }
    made = got; text = now; open(); if (made && !away) hand.play(false); bars();
  }
  const DO = { play() { hand?.play(); }, again() { fetchTheirs(); }, others(on) { others(on === 'on'); },
    okay() { if (!theirs) return; theirsOk = true; try { globalThis.localStorage?.setItem(SEEN, JSON.stringify([...okayed().filter((x) => x !== seenAs()), seenAs()].slice(-200))); } catch { /* it asks again next time */ } look(); }, pick(id) { try { state?.set?.({ what: id }); } catch (err) { console.error('made: which one', err); } what = id; look(); } };

  const marked = createMarkedButtons(ctx, { picked: true, moves: ['next', 'prev', 'select'].map((v) => `${TYPE}/${v}`) });        // its buttons go on the bar while it is picked, or fills the screen
  return {
    ...marked.impl, ownVerbs: () => hand?.ownVerbs() || null, pressVerb: (verb) => !!hand?.pressVerb(verb),        // its own Rewind, for the bar and a voice (maker_play.js)
    init() {
      putStyle(doc);
      mount.innerHTML = '<div class="mk"><div class="mk-main"><div class="mk-top"></div><div class="mk-guide"></div><div class="mk-mid"><div class="mk-stage" tabindex="0" role="group" aria-label="The picture" hidden></div></div><div class="mk-own" data-bar-has></div><div class="mk-bottom"></div></div></div>';
      el = mount.firstElementChild;
      el.addEventListener('click', (e) => {
        touch();
        const b = e.target.closest?.('[data-act]');
        if (b && el.contains(b) && !b.disabled) { const [a, ...rest] = b.dataset.act.split(':'); (DO[a] || hand?.acts[a])?.(rest.join(':')); }
        // Pressed with a finger or a mouse: the keys go back to walking, or Space would press that button again and not jump.
        if (e.detail > 0 && project?.playing()) el.querySelector('.mk-stage').focus({ preventScroll: true });
      });
      const onKey = (e) => { if (!project?.playing() || e.ctrlKey || e.metaKey) return; if (e.type === 'keydown') touch(); hand.key(e, () => { e.preventDefault(); e.stopPropagation(); }); }, letGo = () => view?.letGo();
      el.addEventListener('keydown', onKey); el.addEventListener('keyup', onKey); el.addEventListener('focusout', letGo); doc.defaultView.addEventListener('blur', letGo); offs.push(() => doc.defaultView.removeEventListener('blur', letGo));
      const apply = (s) => { marked.set(s); for (const k of Object.keys(WALK_LIGHT_DEFAULTS)) cfg[k] = s?.[k] ?? WALK_LIGHT_DEFAULTS[k]; cfg.speak = s?.speak !== false; cfg.music = ['always', 'off'].includes(s?.music) ? s.music : 'pressed'; const next = typeof s?.what === 'string' ? s.what : ''; if (next !== what) { what = next; if (shared() && asked && ctx.othersBuilt) fetchTheirs(); else look(); } };
      marked.attach(el);
      light = createWalkLight(el, { settings: () => cfg, ctx, flash: () => flashLimit(ctx), within: () => hand?.asking() || null, onAwake: () => hand?.names() });
      offs.push(bindWalk(bus, TYPE, { next: () => { touch(); light.next(); }, prev: () => { touch(); light.prev(); }, select: () => { touch(); light.select(); } }));
      offs.push(bus.subscribe(`${TYPE}/back`, () => { if (!hand?.unwarn()) hand?.back(); }));
      bars(); apply(state?.get?.()); offs.push(state?.subscribe?.(apply), all.subscribe(look));
      Promise.all([Promise.resolve(kept?.load?.()).catch(() => {}), all.ready()]).then(([, came]) => { if (dead) return; asked = true; sure = came === true; if (shared()) { if (ctx.othersBuilt) fetchTheirs(); else { theirsSaid = PLAIN; bars(); } } else look(); kept?.startPolling?.(); }); Promise.resolve(bricks?.load?.()).then(() => view?.refresh()).catch(() => {});
    },
    settingsChoices: () => ({ what: listed().map((m) => ({ value: m.id, label: m.label })) }),
    titleNow: () => made?.name || '',
    onResize() {},
    onHide() { away = true; touched = false; light?.sleep(); project?.stop(); hand?.calm(); },      // nobody is there to see it, and a hidden picture would go on being drawn
    onShow() { if (!away) return; away = false; if (made && !project?.playing()) hand?.play(false); },
    destroy() {
      if (dead) return; dead = true;
      for (const off of offs) { try { off?.(); } catch { /* gone */ } } offs = [];
      all.destroy(); for (const r of [kept, bricks]) { try { r?.destroy?.(); } catch { /* gone */ } }
      close(); marked.destroy(); light?.destroy(); mount.innerHTML = '';
    },
  };
});
