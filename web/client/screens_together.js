// screens_together.js - SCREENS THAT ACT TOGETHER (row 2.951): ask one, and the others in its group do it with it, in step.
//
// Mike, 2027-01-01: "I guess that could be an issue when I'm doing it in the family room with the 2 Pis, but maybe it could just go on both
// Pis at that time." The weather's people use it first (weather_walk.js). Anything else can: add its name to WHAT in
// server/screens_together.py, which says what may cross and who may send it.
//
// HOW A THING USES IT. The screen that was asked:   const turn = await together.take('weather');  if (!turn) return;   // another has it
//   turn.start(data); turn.at(step); turn.end(); turn.onEnd(fn)     With no group, take() answers at once and the rest do nothing.
// The others:   together.follow('weather', (data, { end }) => ({ at(step) {}, end() {} }))   or null for "not here".
// ONE SPEAKS: only the screen that took it says anything aloud. The others show it.

export const TAKE_WAIT_MS = 700;       // no answer from the server by then: this screen answers by itself, as it did before there were groups
export const QUIET_MS = 90 * 1000;     // the other screen has said nothing for this long: it is gone, and nothing is left standing here

const groupsOf = (data) => (Array.isArray(data?.groups) ? data.groups : []).filter((g) => Array.isArray(g?.screens));
/** The screens `me` acts with, itself left out: [{ id, name }]. PURE. */
export function actsWith(data, me) {
  const g = groupsOf(data).find((x) => x.screens.some((s) => s?.id === me));
  return g ? g.screens.filter((s) => s?.id && s.id !== me) : [];
}
/** The groups with `other` acting with `me`, or no longer. A screen is in one group: it leaves the one it was in. PURE. */
export function setActsWith(data, me, other, on) {
  const mine = actsWith(data, me.id).filter((s) => s.id !== other.id);
  const want = [me, ...mine, ...(on ? [other] : [])];
  const rest = groupsOf(data).map((g) => ({ screens: g.screens.filter((s) => s?.id !== other.id && !want.some((w) => w.id === s?.id)) }));
  return { groups: [...rest, { screens: want.map(({ id, name }) => ({ id, name: name || '' })) }].filter((g) => g.screens.length > 1) };
}

/** `link`: the screen's own connection (drive.js). `others()`: how many screens it acts with. */
export function createTogether({ link, others = () => 0, setTimeout: setT = (f, ms) => setTimeout(f, ms), clearTimeout: clearT = (t) => clearTimeout(t),
  newRun = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}` } = {}) {
  const follows = new Map(), waits = new Map(), mine = new Map();
  let here = null;                   // what this screen is showing because another was asked: { what, run, shown, t }

  const send = (m) => { try { return link.sendTogether(m) === true; } catch { return false; } };
  const drop = (h = here) => { if (!h) return; clearT(h.t); if (here === h) here = null; try { h.shown?.end?.(); } catch (err) { console.error('together: end', err); } };
  const listen = (h) => { clearT(h.t); h.t = setT(() => drop(h), QUIET_MS); };

  const off = link.onTogether((m) => {
    if (m.op === 'claimed') { waits.get(m.run)?.(m.yes === true); return; }
    if (m.op === 'start') {
      const fn = follows.get(m.what);
      if (!fn) return;
      drop();
      const h = { what: m.what, run: m.run, shown: null, t: null };
      try { h.shown = fn(m.data, { end: () => { if (here === h) { clearT(h.t); here = null; send({ op: 'end', what: h.what, run: h.run }); } } }) || null; } catch (err) { console.error('together: start', err); }
      if (h.shown) { here = h; listen(h); }
      return;
    }
    if (m.op === 'at' && here?.run === m.run) { listen(here); try { here.shown.at?.(m.step); } catch (err) { console.error('together: at', err); } }
    if (m.op === 'end') {
      if (here?.run === m.run) drop();
      const t = mine.get(m.run);
      if (t) { mine.delete(m.run); for (const fn of t) { try { fn(); } catch (err) { console.error('together: ended', err); } } }
    }
  });

  return {
    async take(what) {
      const run = newRun(), ends = new Set();
      const together = others() > 0;
      if (together) {
        const yes = await new Promise((done) => {
          const t = setT(() => end(true), TAKE_WAIT_MS);
          const end = (v) => { waits.delete(run); clearT(t); done(v); };
          waits.set(run, end);
          if (!send({ op: 'claim', what, run })) end(true);
        });
        if (!yes) return null;
      }
      let on = false;
      return {
        start(data) { if (!together || on) return; on = send({ op: 'start', what, run, data }); if (on) mine.set(run, ends); },
        at(step) { if (on) send({ op: 'at', what, run, step }); },
        end() { if (!on) return; on = false; mine.delete(run); send({ op: 'end', what, run }); },
        onEnd(fn) { ends.add(fn); },
      };
    },
    follow(what, fn) { follows.set(what, fn); return () => { if (follows.get(what) === fn) follows.delete(what); }; },
    destroy() { off?.(); drop(); follows.clear(); waits.clear(); mine.clear(); },
  };
}

/**
 * This screen's part in it, and its rows in Settings. `state`: the account's groups (state.js). `me`: { id, name }. `screensOn()`: this
 * account's screens that are on now. `onChange()`: the rows have changed. Nothing is listed before `connect(link)`: a screen with no
 * connection cannot be asked.
 */
export function openScreensTogether({ state, me, screensOn = async () => [], onChange = () => {}, now = () => Date.now() } = {}) {
  let t = null, seen = [], asked = -Infinity;
  const follows = [];
  const data = () => { try { return state?.get?.() || {}; } catch { return {}; } };
  const others = () => actsWith(data(), me.id);
  const offs = [];
  return {
    connect(link) {
      t = createTogether({ link, others: () => others().length });
      for (const f of follows) f.off = t.follow(f.what, f.fn);
      try { const off = state?.subscribe?.(onChange); if (typeof off === 'function') offs.push(off); state?.load?.()?.catch?.(() => {}); state?.startPolling?.(); } catch (err) { console.error('together: the groups', err); }
    },
    take: async (what) => (t ? t.take(what) : undefined),
    follow(what, fn) { const f = { what, fn, off: t?.follow(what, fn) }; follows.push(f); return () => { f.off?.(); follows.splice(follows.indexOf(f), 1); }; },
    /** The others, on now or already chosen: [{ id, name, on }]. Asking for them looks again who is on, at most every LOOK_MS. */
    list() {
      if (!t) return null;
      if (now() - asked > LOOK_MS) {
        asked = now();
        Promise.resolve().then(screensOn).then((l) => { const was = JSON.stringify(seen); seen = (Array.isArray(l) ? l : []).filter((s) => s?.id && s.id !== me.id); if (JSON.stringify(seen) !== was) onChange(); }).catch(() => {});
      }
      const on = others(), ids = new Set(on.map((s) => s.id));
      return [...on.map((s) => ({ id: s.id, name: seen.find((x) => x.id === s.id)?.name || s.name || 'A screen', on: true })), ...seen.filter((s) => !ids.has(s.id)).map((s) => ({ id: s.id, name: s.name || 'A screen', on: false }))]
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    set(other, on) {
      if (!seen.some((s) => s.id === other.id)) seen = [...seen, { id: other.id, name: other.name }];      // turned off, it stays listed to turn on again
      state?.set?.(setActsWith(data(), me, other, on));
    },
    destroy() { for (const off of offs) { try { off(); } catch { /* gone */ } } t?.destroy(); t = null; try { state?.destroy?.(); } catch { /* gone */ } },
  };
}
const LOOK_MS = 8 * 1000;              // Settings is drawn again on every press; who is on does not change that often
