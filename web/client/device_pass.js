// device_pass.js — ONE PERSON'S GAME RESULTS ON ALL THEIR OWN DEVICES (row 2.767, beta). The device's half of
// web/server/device_pass.py, whose header says why the site carries them and does not keep them.
//
// Mike, 2026-12-24: "a good way to go back and forth between the computer score-wise, computer and phone, and have like my scores
// and stats saved on each without saving on the website".
//
// EACH DEVICE HOLDS A WHOLE COPY, in the browser's own storage, beside its own results (history_place.js's store). What came from
// another device is kept apart, in a record named for where it was played: `gameplay:~<device>~<screen>`. So this device's own
// records are never rewritten by another, and turning this off, or on again, loses and doubles nothing.
//
// WHAT IS SENT: every result this person has here, the old ones too the first time a device joins; after that only new ones. How
// far each record has gone to each device is written on the record (`sent`), as for the folder. A device that joins later (a new
// phone) is also sent what others passed here before it came, so it can get back what a lost phone had already handed on.
//
// NOTHING IS SAID TO BE HERE UNTIL IT IS WRITTEN DOWN: the site deletes a letter only when told, and is told after the write.

export const PASS_FIELD = 'gamesPass';          // = web/server/device_pass.py PASS_FIELD
/** Do this person's game results go to their other devices? On unless they chose otherwise: device_pass.py is_on argues it, and has the
 *  same rule. `row`: their history-place row. PURE. */
export const passWanted = (row) => (typeof row?.[PASS_FIELD] === 'boolean' ? row[PASS_FIELD] : row?.games !== 'device')
  && !['us', 'log'].includes(row?.games);   // those follow the person already
export const PASS_KEEP_DAYS = 30;               // = device_pass.py KEEP_DAYS (test_device_pass.py)
const STREAM = 'gameplay';
const DAY = 24 * 3600 * 1000;
// lookMs: how often a page that is open looks, when the site has not told it (push.js) that something came. Five minutes: each
// look is a request from every open screen, and a new result is announced at once anyway.
// aloneMs: the same while no other device takes part. The site says at once when one joins, so this is only for when that is missed.
// soonMs: = history_place.js syncDelayMs, for the same reason: a run of answers is one letter.
export const PASS_DEFAULTS = Object.freeze({ lookMs: 5 * 60 * 1000, aloneMs: 30 * 60 * 1000, soonMs: 1500 });

const ROUNDS = '.rounds';                       // = history_place.js roundsKey
const plain = (key) => String(key).slice(STREAM.length + 1);
export const isPassed = (key) => String(key || '').startsWith(`${STREAM}:~`);
/** Which device a passed record was played on, or ''. */
export const playedOn = (key) => (isPassed(key) ? plain(key).split('~')[1] || '' : '');
const mark = (o) => `pass@${o.device}@${o.joined}`;
/** One result, told from another: when, and what. */
export const rowId = (r) => `${r.created_at}|${JSON.stringify(r.data)}`;

/** Two lists of rows as one, oldest first, each once, the newest `keep`. PURE. */
export function joinRows(a, b, keep) {
  const had = new Set();
  return [...(a || []), ...(b || [])].filter((r) => { const id = rowId(r); return !had.has(id) && !!had.add(id); })
    .sort((x, y) => String(x.created_at).localeCompare(String(y.created_at))).slice(-keep);
}

/** What of one record goes to one other device now, after how far it has gone there. PURE. */
export function toSend(rec, other) {
  const from = String((rec.sent || {})[mark(other)] || '');
  if (playedOn(rec.k) === other.device) return [];                 // its own, come back
  // Another device's results are that device's to send. They are handed on only to somebody who joined after they were played
  // (and a day more, for two clocks that differ).
  const until = isPassed(rec.k) ? new Date(Date.parse(other.joined) + DAY).toISOString() : '';
  return (rec.rows || []).filter((r) => r && r.data && String(r.created_at || '') > from && (!until || r.created_at < until));
}

/**
 *   device            this browser's code (history_place.js deviceTag); '' : it cannot keep one, so it takes no part
 *   on()              has the person turned it on
 *   post(body)        the site's route: { ok, status, json }
 *   mine()            [{ store, rec }]: this person's game-result records here, their own and passed ones
 *   store()           where a passed record is written
 *   who()             the person
 *   keep(key), rowMax, batch   how many rows a record holds; the biggest row and most rows the site takes
 *   arrived()         something new was written down here
 *   changed()         the page's reading changed
 */
export function createDevicePass({ device, on, post, mine, store, who, keep, kinds, rowMax, batch, arrived = () => {}, changed = () => {},
  setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (t) => clearTimeout(t), opts = {} }) {
  const o = { ...PASS_DEFAULTS, ...opts };
  let running = null, again = false, timer = null, stopped = false;
  const state = { others: null, at: 0, got: 0, sent: 0, why: '' };
  const size = (d) => new TextEncoder().encode(JSON.stringify(d ?? null)).length;
  const failed = (res) => { state.why = res.status === 403 ? '' : (res.status ? 'site' : 'offline'); };

  async function write(letter) {
    const scope = String(letter.scope || '');
    const at = scope.startsWith('~') ? scope : `~${letter.from}~${scope}`;
    const base = `${STREAM}:${at.endsWith(ROUNDS) ? at.slice(0, -ROUNDS.length) : at}`;
    const rows = (letter.rows || []).filter((r) => r && kinds.includes(r.kind) && r.data && typeof r.data === 'object' && Number.isFinite(Date.parse(r.at)))
      .map((r) => ({ kind: r.kind, created_at: r.at, data: r.data }));
    let n = 0;
    // Rounds in a record of their own, as this device's are (history_place.js ROUNDS_KEEP says why).
    for (const [key, list] of [[base + ROUNDS, rows.filter((r) => r.kind === 'round')], [base, rows.filter((r) => r.kind !== 'round')]]) {
      if (!list.length) continue;
      await store().update(key, (r) => {
        const had = new Set(r.rows.map(rowId));
        n += list.filter((x) => !had.has(rowId(x))).length;
        return { ...r, who: r.who || who(), rows: joinRows(r.rows, list, keep(key)) };
      });
    }
    return n;
  }

  /** Take what waits here. Resolves the site's last answer, or null when it did not answer. */
  async function take() {
    let got = [], fresh = 0, ans = null;
    try {
      for (;;) {
        const res = await post({ device, got });
        if (!res.ok) { failed(res); return null; }
        ans = res.json || {};
        got = [];
        for (const l of ans.letters || []) { fresh += await write(l); got.push(l.id); }
        if (!got.length) return ans;
      }
    } finally {
      if (fresh) { state.got += fresh; try { arrived(); } catch (e) { console.error('device pass: arrived', e); } }
    }
  }

  async function look() {
    const ans = await take();
    if (!ans) return;
    state.others = ans.others || []; state.at = Date.now(); state.why = '';
    const live = new Set(state.others.map(mark));
    others: for (const other of state.others) {
      if (other.full) continue;             // as much waits for it as may (device_pass.py WAIT_MAX): the rest stays here until it has collected
      for (const { store: st, rec } of await mine()) {
        const todo = toSend(rec, other);
        for (let i = 0; i < todo.length; i += batch) {
          const part = todo.slice(i, i + batch), last = String(part[part.length - 1].created_at);
          const rows = part.filter((r) => size(r.data) <= rowMax).map((r) => ({ kind: r.kind, at: String(r.created_at), data: r.data }));
          if (rows.length) {
            const res = await post({ device, to: other.device, joined: other.joined, scope: plain(rec.k), rows });
            if (!res.ok) {
              // Offline, turned off, full or busy: from here again the next time. Refused for what is in it: it would be again.
              if (![400, 413].includes(res.status)) { failed(res); return; }
            } else if (!res.json?.sent) {
              if ((res.json?.others || []).some((x) => x.device === other.device && x.joined === other.joined && x.full)) continue others;
              again = true; return;          // it left, or joined afresh, meanwhile
            }
            else state.sent += rows.length;
          }
          await st.update(rec.k, (r) => {
            const sent = Object.fromEntries(Object.entries(r.sent || {}).filter(([k]) => !k.startsWith('pass@') || live.has(k)));
            return { ...r, sent: { ...sent, [mark(other)]: last } };
          });
        }
      }
    }
  }

  /** Look now: take what waits, send what is new. One at a time; asked for meanwhile, once more after. Never throws. */
  function run() {
    if (stopped || !device || !on()) return Promise.resolve();
    if (running) { again = true; return running; }
    again = false;
    running = look().catch((e) => { console.error('device pass', e); state.why = 'device'; })
      .finally(() => { running = null; if (stopped) return; if (timer == null) next(state.others && !state.others.length ? o.aloneMs : o.lookMs); changed(); if (again) soon(); });
    return running;
  }
  function next(ms) {
    if (stopped) return;
    if (timer != null) clearTimer(timer);
    timer = setTimer(() => { timer = null; run(); }, ms);
  }
  function soon() { if (device && on()) next(o.soonMs); }
  return { run, soon, state, write, destroy() { stopped = true; if (timer != null) clearTimer(timer); timer = null; } };
}
